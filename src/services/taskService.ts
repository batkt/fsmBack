import { tooBokhruulakh, uldegdelUurchlukh } from "../utils/baraaUldegdel";
import { ensureFsmConn } from "../utils/fsmConn";
import { mglIjilUdur, mglKhesguud, mglOgnoo, mglUdriinEkhlel, mglUdriinTugsgul } from "../utils/mglTsag";
const getTaskModel = require("../models/task");
const getBaraaModel = require("../models/baraa");
const getProjectModel = require("../models/project");

// All functions require explicit conn for per-org FSM DB.

export const taskJagsaalt = async (query: any, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  return await getTaskModel(baseConn, true).find(query).sort({ createdAt: -1 }).lean();
};

export const taskUusgekh = async (data: any, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  const TaskModel = getTaskModel(baseConn, true);
  const ProjectModel = getProjectModel(baseConn, true);
  const BaraaModel = getBaraaModel(baseConn, true);
  const project = await ProjectModel.findById(data.projectId);
  if (!project) throw new Error("Төсөл олдсонгүй");

  const prefix = (project.ner).substring(0, 3).toUpperCase();

  const createSingleTask = async (taskData: any) => {
    const updatedProject = await ProjectModel.findByIdAndUpdate(
      taskData.projectId,
      { $inc: { taskCount: 1 } },
      { new: true }
    );

    const taskNumber = updatedProject.taskCount;
    const formattedNumber = taskNumber.toString().padStart(4, "0");

    taskData.taskId = `${prefix}-${formattedNumber}`;
    if (project.color) {
      taskData.color = project.color;
    }

    // Inherit baiguullagiinId and barilgiinId from project if not provided
    if (!taskData.baiguullagiinId && project.baiguullagiinId) {
      taskData.baiguullagiinId = project.baiguullagiinId;
    }
    if (!taskData.barilgiinId && project.barilgiinId) {
      taskData.barilgiinId = project.barilgiinId;
    }
    if (!taskData.uilchluulegchId && project.uilchluulegchId) {
      taskData.uilchluulegchId = project.uilchluulegchId;
    }

    // Handle Full Day (isDay) normalization
    if (taskData.isDay) {
      if (taskData.ekhlekhOgnoo) {
        taskData.ekhlekhTsag = mglUdriinEkhlel(taskData.ekhlekhOgnoo);
      }
      if (taskData.duusakhOgnoo) {
        taskData.duusakhTsag = mglUdriinTugsgul(taskData.duusakhOgnoo);
      }
    }

    const task = await TaskModel.create(taskData);

    // If task has baraa usage defined, decrease baraa inventory (uldegdel)
    if (Array.isArray(taskData.baraa) && taskData.baraa.length > 0) {
      for (const item of taskData.baraa) {
        if (!item || !item.baraaId) continue;
        const qty = Number(item.too) || 0;
        if (qty === 0) continue;

        const baraaDoc = await BaraaModel.findById(item.baraaId).lean();
        const shirhegiinToo = baraaDoc?.shirhegiinToo || 1;
        // Ширхэгийг хайрцгийн бутархай болгож яг хөрвүүлнэ. Өмнө нь
        // `Math.ceil` байсан тул 10 ширхэгтэй хайрцгаас 3 ширхэг зарцуулахад
        // бүтэн 1 хайрцаг хасагддаг байсан.
        const decrementAmount = baraaDoc?.negj === 'haire'
          ? Math.abs(qty) / shirhegiinToo
          : Math.abs(qty);

        // Үлдэгдэл сөрөг рүү орохыг зөвшөөрөхгүй.
        const bolomjit = Number(baraaDoc?.uldegdel) || 0;
        if (decrementAmount - bolomjit > 1e-6) {
          throw new Error(
            `"${baraaDoc?.ner || "Бараа"}" барааны үлдэгдэл хүрэлцэхгүй байна.`
          );
        }

        await uldegdelUurchlukh(BaraaModel, item.baraaId, -decrementAmount);
      }
    }

    // Automatically add assigned employees to project's ajiltnuud array
    const employeesToAdd: string[] = [];
    if (taskData.hariutsagchId) {
      employeesToAdd.push(taskData.hariutsagchId);
    }
    if (taskData.ajiltnuud && Array.isArray(taskData.ajiltnuud)) {
      employeesToAdd.push(...taskData.ajiltnuud);
    }

    if (employeesToAdd.length > 0) {
      await ProjectModel.findByIdAndUpdate(
        taskData.projectId,
        { $addToSet: { ajiltnuud: { $each: employeesToAdd } } },
        { new: true }
      );
    }

    return task;
  };

  const startDate = data.ekhlekhOgnoo ? new Date(data.ekhlekhOgnoo) : null;
  const endDate = data.duusakhOgnoo ? new Date(data.duusakhOgnoo) : null;

  // Өдрийн тооцоог Монголын цагаар хийнэ (сервер UTC дээр ажилладаг).
  const isMultiDay = startDate && endDate && !mglIjilUdur(startDate, endDate);

  if ((data.isLoop || isMultiDay) && startDate && endDate) {

    // Safety check for insane ranges (e.g. > 1 year)
    const diffTime = Math.abs(endDate.getTime() - startDate.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    if (diffDays > 366) throw new Error("Давтагдах хугацаа хэтэрхий урт байна (макс 1 жил)");

    // Өдөр бүрийн эхлэх/дуусах цаг (Монголын цагаар)
    const ekhTsag = mglKhesguud(data.ekhlekhTsag || startDate);
    const tugTsag = mglKhesguud(data.duusakhTsag || endDate);
    const s = mglKhesguud(startDate);
    const tugsgukhUdur = mglUdriinEkhlel(endDate).getTime();
    const weekdaysOnly = data.loopWeekdaysOnly === true || data.loopWeekdaysOnly === 'true';

    // Ажиллах өдрүүдийг эхлээд тоолно — материалыг өдрүүдэд хуваахад хэрэгтэй.
    const udruud: Date[] = [];
    for (let i = 0; ; i++) {
      const udriinEkhlel = mglOgnoo(s.on, s.sar, s.udur + i);
      if (udriinEkhlel.getTime() > tugsgukhUdur) break;
      const g = mglKhesguud(udriinEkhlel).garag;
      if (weekdaysOnly && (g === 0 || g === 6)) continue;
      udruud.push(udriinEkhlel);
    }
    if (udruud.length === 0) throw new Error("Сонгосон хугацаанд ажлын өдөр алга байна");

    // Менежерийн өгсөн материал нь бүх хугацааны нийт хэмжээ тул өдөр бүрт
    // тэнцүү хуваана. Бутархайн алдаа гаргахгүйн тулд сүүлийн өдөр үлдэгдлийг авна.
    const niitBaraa: any[] = Array.isArray(data.baraa) ? data.baraa : [];
    const udriinBaraa = (udriinIndex: number) =>
      niitBaraa.map((b: any) => {
        const niit = Math.abs(Number(b?.too) || 0);
        const negUdur = tooBokhruulakh(niit / udruud.length, 3);
        const too = udriinIndex === udruud.length - 1
          ? tooBokhruulakh(niit - negUdur * (udruud.length - 1))
          : negUdur;
        const une = Number(b?.une) || 0;
        return { ...b, too, niitUne: tooBokhruulakh(une * too) };
      }).filter((b: any) => b.too > 0);

    let firstTaskCreated: any = null;

    for (let idx = 0; idx < udruud.length; idx++) {
      const udriinEkhlel = udruud[idx]!;
      const p = mglKhesguud(udriinEkhlel);

      const dayData = { ...data, baraa: udriinBaraa(idx) };

      let dayStart: Date;
      let dayEnd: Date;
      if (data.isDay) {
        dayStart = udriinEkhlel;
        dayEnd = mglOgnoo(p.on, p.sar, p.udur, 23, 59, 59, 999);
      } else {
        dayStart = mglOgnoo(p.on, p.sar, p.udur, ekhTsag.tsag, ekhTsag.minut, ekhTsag.sekund, ekhTsag.ms);
        dayEnd = mglOgnoo(p.on, p.sar, p.udur, tugTsag.tsag, tugTsag.minut, tugTsag.sekund, tugTsag.ms);
      }

      // Нэг баримт = нэг өдөр (Монголын цагаар). isLoop-ийг дүрс харуулахад үлдээнэ.
      dayData.ekhlekhOgnoo = dayStart;
      dayData.duusakhOgnoo = dayEnd;
      dayData.ekhlekhTsag = dayStart;
      dayData.duusakhTsag = dayEnd;
      dayData.khugatsaaDuusakhOgnoo = dayEnd;

      const task = await createSingleTask(dayData);
      if (!firstTaskCreated) firstTaskCreated = task;
    }
    
    return firstTaskCreated;
  } else {
    return await createSingleTask(data);
  }
};


export const taskZasakh = async (id: string, data: any, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  const TaskModel = getTaskModel(baseConn, true);
  const ProjectModel = getProjectModel(baseConn, true);
  const BaraaModel = getBaraaModel(baseConn, true);

  // Dates are saved as-is from frontend (no conversion)
  // Frontend should send dates in the format it wants stored

  // Get the task to find its projectId and current baraa usage
  const existingTask = await TaskModel.findById(id).lean();
  if (!existingTask) return null;

  // Үүсгэсэн ажилтныг засварлахаар өөрчлөхгүй; сануулгын тугийг гаднаас тавихгүй.
  delete data.uusgesenAjiltniiId;
  delete data.duusakhSanuulgaIlgeesen;
  {
    // Эцсийн хугацаа өөрчлөгдвөл "хугацаа дуусахад ойртлоо" сануулга дахин очно.
    const { daalgavriinKhugatsaa } = require("./taskOnooService");
    const umnukh = daalgavriinKhugatsaa(existingTask);
    const shine = daalgavriinKhugatsaa({ ...existingTask, ...data });
    if ((umnukh?.getTime() ?? null) !== (shine?.getTime() ?? null)) {
      data.duusakhSanuulgaIlgeesen = false;
    }
  }

  // Handle Full Day (isDay) normalization for updates
  const isDay = data.isDay !== undefined ? data.isDay : existingTask.isDay;
  if (isDay) {
    if (data.ekhlekhOgnoo || existingTask.ekhlekhOgnoo) {
      data.ekhlekhTsag = mglUdriinEkhlel(data.ekhlekhOgnoo || existingTask.ekhlekhOgnoo);
    }
    if (data.duusakhOgnoo || existingTask.duusakhOgnoo) {
      data.duusakhTsag = mglUdriinTugsgul(data.duusakhOgnoo || existingTask.duusakhOgnoo);
    }
  }

  // Handle duussanOgnoo and timers
  if (data.tuluv === "duussan" && existingTask.tuluv !== "duussan") {
    data.duussanOgnoo = new Date();
    // Stop all active timers
    if (Array.isArray(existingTask.ajiltanTsag)) {
      data.ajiltanTsag = existingTask.ajiltanTsag.map((entry: any) => {
        if (!entry.duusakhTsag) {
          entry.duusakhTsag = data.duussanOgnoo;
          const durationMs = data.duussanOgnoo.getTime() - new Date(entry.ekhlekhTsag).getTime();
          entry.tsagMinute = Math.round(durationMs / (1000 * 60));
        }
        return entry;
      });
    }
  } else if (data.tuluv && data.tuluv !== "duussan") {
    data.duussanOgnoo = null;
  }

  // If baraa is being updated, adjust inventory based on difference
  if (Array.isArray(data.baraa)) {
    const oldBaraa = Array.isArray(existingTask.baraa) ? existingTask.baraa : [];
    const newBaraa = data.baraa;

    // Build maps baraaId -> total quantity
    const sumById = (items: any[]) => {
      const map = new Map<string, number>();
      for (const it of items) {
        if (!it || !it.baraaId) continue;
        const idStr = String(it.baraaId);
        const qty = Number(it.too) || 0;
        if (!map.has(idStr)) map.set(idStr, 0);
        map.set(idStr, (map.get(idStr) || 0) + qty);
      }
      return map;
    };

    const oldMap = sumById(oldBaraa);
    const newMap = sumById(newBaraa);

    const allIds = new Set<string>([...Array.from(oldMap.keys()), ...Array.from(newMap.keys())]);

    for (const baraaId of allIds) {
      const oldQty = oldMap.get(baraaId) || 0;
      const newQty = newMap.get(baraaId) || 0;
      // 0.1 + 0.2 гэх мэт нийлбэрийн алдаанаас болж хоосон өөрчлөлт хийхгүй.
      const delta = tooBokhruulakh(newQty - oldQty);

      if (delta === 0) continue;

      const baraaDoc = await BaraaModel.findById(baraaId).lean();
      const shirhegiinToo = baraaDoc?.shirhegiinToo || 1;

      // Ширхэгийн зөрүүг хайрцгийн бутархай болгож яг хөрвүүлнэ (Math.ceil-гүй).
      const adjustedDelta = baraaDoc?.negj === 'haire'
        ? delta / shirhegiinToo
        : delta;

      // Зарцуулалт нэмэгдэж байгаа үед үлдэгдэл хүрэлцэхийг шалгана.
      const bolomjit = Number(baraaDoc?.uldegdel) || 0;
      if (adjustedDelta > 0 && adjustedDelta - bolomjit > 1e-6) {
        throw new Error(
          `"${baraaDoc?.ner || "Бараа"}" барааны үлдэгдэл хүрэлцэхгүй байна.`
        );
      }

      // If delta > 0, we are using more → decrease inventory
      // If delta < 0, we reduced usage → increase inventory back
      await uldegdelUurchlukh(BaraaModel, baraaId, -adjustedDelta);
    }
  }

  const updatedTask = await TaskModel.findByIdAndUpdate(id, data, { new: true }).lean();

  // Дуусгасан бол тохируулсан оноог автоматаар тавьж, менежерт мэдэгдэнэ
  if (data.tuluv === "duussan" && existingTask.tuluv !== "duussan") {
    const { duussanDaalgavarOnooKhiiye } = require("./taskOnooService");
    await duussanDaalgavarOnooKhiiye(String(id), baseConn);
  }

  // Automatically add assigned employees to project's ajiltnuud array
  const employeesToAdd: string[] = [];
  if (data.hariutsagchId) {
    employeesToAdd.push(data.hariutsagchId);
  }
  if (data.ajiltnuud && Array.isArray(data.ajiltnuud)) {
    employeesToAdd.push(...data.ajiltnuud);
  }

  if (employeesToAdd.length > 0) {
    await ProjectModel.findByIdAndUpdate(
      existingTask.projectId,
      { $addToSet: { ajiltnuud: { $each: employeesToAdd } } },
      { new: true }
    );
  }

  return updatedTask;
};

export const taskUstgakh = async (id: string, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  return await getTaskModel(baseConn, true).findByIdAndDelete(id);
};

export const taskNegAvakh = async (id: string, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  return await getTaskModel(baseConn, true).findById(id).lean();
};

/**
 * Start time tracking for an employee on a task
 * Creates a new time entry with start time (no end time yet)
 */
export const startTaskTime = async (taskId: string, ajiltniiId: string, tailbar: string | undefined, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  const TaskModel = getTaskModel(baseConn, true);

  const task = await TaskModel.findById(taskId);
  if (!task) {
    throw new Error("Даалгавар олдсонгүй");
  }

  // Check if employee already has an active time entry (started but not ended)
  const existingEntries = Array.isArray(task.ajiltanTsag) ? task.ajiltanTsag : [];
  const activeEntry = existingEntries.find(
    (entry: any) => entry.ajiltniiId === ajiltniiId && !entry.duusakhTsag
  );

  if (activeEntry) {
    throw new Error("Энэ ажилтан аль хэдийн цаг тоолж эхэлсэн байна");
  }

  // Add new time entry with start time
  const startTime = new Date();
  const newTimeEntry = {
    ajiltniiId: ajiltniiId,
    ekhlekhTsag: startTime,
    duusakhTsag: null,
    tsagMinute: null,
    tailbar: tailbar || "",
    ognoo: startTime
  };

  const updatedTask = await TaskModel.findByIdAndUpdate(
    taskId,
    { $push: { ajiltanTsag: newTimeEntry } },
    { new: true }
  ).lean();

  return {
    success: true,
    task: updatedTask,
    timeEntry: newTimeEntry,
    message: "Цаг тоолох эхэлсэн"
  };
};

/**
 * End time tracking for an employee on a task
 * Finds the active entry (no duusakhTsag) and updates it with end time and calculated duration
 */
export const endTaskTime = async (taskId: string, ajiltniiId: string, tailbar: string | undefined, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  const TaskModel = getTaskModel(baseConn, true);

  const task = await TaskModel.findById(taskId);
  if (!task) {
    throw new Error("Даалгавар олдсонгүй");
  }

  const existingEntries = Array.isArray(task.ajiltanTsag) ? task.ajiltanTsag : [];
  
  // Find the active entry (started but not ended) for this employee
  const activeEntryIndex = existingEntries.findIndex(
    (entry: any) => entry.ajiltniiId === ajiltniiId && !entry.duusakhTsag
  );

  if (activeEntryIndex === -1) {
    throw new Error("Энэ ажилтан цаг тоолж эхлээгүй байна");
  }

  const activeEntry = existingEntries[activeEntryIndex];
  const endTime = new Date();
  const startTime = new Date(activeEntry.ekhlekhTsag);
  
  // Calculate duration in minutes
  const durationMs = endTime.getTime() - startTime.getTime();
  const durationMinutes = Math.round(durationMs / (1000 * 60));

  // Update the specific entry in the array
  const updatedEntries = [...existingEntries];
  updatedEntries[activeEntryIndex] = {
    ...activeEntry,
    duusakhTsag: endTime,
    tsagMinute: durationMinutes,
    tailbar: tailbar || activeEntry.tailbar || ""
  };

  const updatedTask = await TaskModel.findByIdAndUpdate(
    taskId,
    { $set: { ajiltanTsag: updatedEntries } },
    { new: true }
  ).lean();

  return {
    success: true,
    task: updatedTask,
    timeEntry: updatedEntries[activeEntryIndex],
    durationMinutes: durationMinutes,
    message: `Цаг тоолох дууссан. Нийт: ${durationMinutes} минут`
  };
};
