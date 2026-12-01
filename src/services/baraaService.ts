import { uldegdelUurchlukh } from "../utils/baraaUldegdel";
import { ensureFsmConn } from "../utils/fsmConn";
const getBaraaModel = require("../models/baraa");
const getTaskModel = require("../models/task");
const getBaraaOrlogoModel = require("../models/baraaOrlogo");

// All functions require explicit conn for per-org FSM DB.

export const baraaJagsaalt = async (query: any, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  return await getBaraaModel(baseConn, true).find(query).sort({ createdAt: -1 }).lean();
};

export const baraaUusgekh = async (data: any, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  return await getBaraaModel(baseConn, true).create(data);
};

export const baraaAshiglalatTimeline = async (
  baiguullagiinId: string,
  barilgiinId: string,
  startDate: Date | undefined,
  endDate: Date | undefined,
  conn: any
) => {
  const baseConn = ensureFsmConn(conn);
  const TaskModel = getTaskModel(baseConn, true);

  const query: any = {
    baiguullagiinId,
    barilgiinId,
    "baraa.0": { $exists: true }
  };

  if (startDate || endDate) {
    const dateQuery: any = {};
    if (startDate) dateQuery.$gte = startDate;
    if (endDate) dateQuery.$lte = endDate;
    query["baraa.ognoo"] = dateQuery;
  }

  const tasks = await TaskModel.find(query)
    .select("ner taskId baraa hariutsagchId ajiltnuud createdAt projectId")
    .lean();

  const ProjectModel = require("../models/project")(baseConn, true);
  const projectIds = [...new Set(tasks.map((t: any) => t.projectId).filter(Boolean))];
  const projects = await ProjectModel.find({ _id: { $in: projectIds } }).select("ner").lean();
  const projectNameMap: any = {};
  projects.forEach((p: any) => { projectNameMap[String(p._id)] = p.ner; });

  // Ажилтны нэр. Нэр олдохгүй байх нь зарцуулалтын түүхийг бүхэлд нь
  // унагаах шалтгаан болох ёсгүй — өмнө нь `models/ajiltan` файл байхгүйгээс
  // энэ endpoint үргэлж 500 буцааж, дэлгэц дээр "Дата байхгүй" гэж
  // харагддаг байсан.
  const ajiltanNameMap: any = {};
  try {
    const AjiltanModel = require("../models/ajiltan")(baseConn, false);
    const ajiltanIds = new Set<string>();
    tasks.forEach((t: any) => {
      if (t.hariutsagchId) ajiltanIds.add(t.hariutsagchId);
      if (Array.isArray(t.ajiltnuud)) t.ajiltnuud.forEach((a: string) => ajiltanIds.add(a));
    });
    if (ajiltanIds.size > 0) {
      const ajiltnuud = await AjiltanModel.find({ _id: { $in: Array.from(ajiltanIds) } })
        .select("ner nevtrekhNer")
        .lean();
      ajiltnuud.forEach((a: any) => { ajiltanNameMap[String(a._id)] = a.ner || a.nevtrekhNer || "Ажилтан"; });
    }
  } catch (err) {
    console.error("Ажилтны нэр тодорхойлоход алдаа:", err);
  }

  const entries: any[] = [];

  tasks.forEach((task: any) => {
    if (!Array.isArray(task.baraa)) return;

    // Determine responsible employee name(s) for this task
    const employeeIds: string[] = [];
    if (task.hariutsagchId) employeeIds.push(task.hariutsagchId);
    if (Array.isArray(task.ajiltnuud)) employeeIds.push(...task.ajiltnuud);
    const uniqueEmployeeIds = [...new Set(employeeIds)];
    const employeeNames = uniqueEmployeeIds.map(id => ajiltanNameMap[id] || "Ажилтан");

    task.baraa.forEach((b: any) => {
      const too = Math.abs(Number(b.too) || 0);
      if (too <= 0) return;

      const entryDate = new Date(b.ognoo || task.createdAt);
      if (startDate && entryDate < startDate) return;
      if (endDate && entryDate > endDate) return;

      entries.push({
        ognoo: entryDate.toISOString().slice(0, 10), // YYYY-MM-DD
        taskId: task._id,
        taskNer: task.ner,
        taskCode: task.taskId,
        projectNer: projectNameMap[String(task.projectId)] || "",
        baraaId: b.baraaId,
        baraaNer: b.ner,
        negj: b.negj,
        too,
        ajiltniiIds: uniqueEmployeeIds,
        ajiltniiNers: employeeNames
      });
    });
  });

  // Sort newest first
  entries.sort((a, b) => (a.ognoo < b.ognoo ? 1 : -1));

  return entries;
};
export interface OrlogoNemelt {
  khairtsag?: any;
  zadgai?: any;
  ajiltniiId?: string;
  ajiltniiNer?: string;
  une?: any;
  niitUne?: any;
  ekhSurvalj?: "excel" | "gar";
  importId?: string;
  orlogiinId?: string;
  niiluulegchId?: string;
  niiluulegchNer?: string;
  barimtiinDugaar?: string;
}

function toonEsekh(utga: any) {
  return utga !== undefined && utga !== null && utga !== "" && Number.isFinite(Number(utga));
}

/**
 * Орлогын түүхийн нэг мөр бичнэ. Гараар орлого авах (baraaIncomeNemekh)
 * болон Excel импорт хоёулаа үүгээр дамжина.
 */
export const baraaOrlogoMurBichikh = async (
  baseConn: any,
  umnukh: any,
  updated: any,
  too: number,
  tailbar: string,
  ognoo: any,
  nemelt: OrlogoNemelt = {},
) => {
  const mur: any = {
    baraaId: String(umnukh._id),
    baraaNer: umnukh.ner || "",
    negj: umnukh.negj || "shirheg",
    too: Math.abs(too),
    khairtsag: Number(nemelt.khairtsag) || 0,
    zadgai: Number(nemelt.zadgai) || 0,
    shirhegiinToo: umnukh.shirhegiinToo || 1,
    umnukhUldegdel: umnukh.uldegdel || 0,
    daraakhUldegdel: updated.uldegdel || 0,
    tailbar: tailbar || "",
    ognoo: ognoo ? new Date(ognoo) : new Date(),
    ekhSurvalj: nemelt.ekhSurvalj || "gar",
    ajiltniiId: nemelt.ajiltniiId || "",
    ajiltniiNer: nemelt.ajiltniiNer || "",
    baiguullagiinId: umnukh.baiguullagiinId,
    barilgiinId: umnukh.barilgiinId,
  };
  if (toonEsekh(nemelt.une)) mur.une = Number(nemelt.une);
  if (toonEsekh(nemelt.niitUne)) mur.niitUne = Number(nemelt.niitUne);
  else if (toonEsekh(nemelt.une)) mur.niitUne = Number(nemelt.une) * Math.abs(too);
  if (nemelt.importId) mur.importId = nemelt.importId;
  if (nemelt.orlogiinId) mur.orlogiinId = nemelt.orlogiinId;
  if (nemelt.niiluulegchId) mur.niiluulegchId = nemelt.niiluulegchId;
  if (nemelt.niiluulegchNer) mur.niiluulegchNer = nemelt.niiluulegchNer;
  if (nemelt.barimtiinDugaar) mur.barimtiinDugaar = nemelt.barimtiinDugaar;

  return await getBaraaOrlogoModel(baseConn, true).create(mur);
};

export const baraaIncomeNemekh = async (
  baraaId: string,
  too: number,
  tailbar: string,
  ognoo: any,
  conn: any,
  nemelt: OrlogoNemelt = {},
) => {
  const baseConn = ensureFsmConn(conn);
  const BaraaModel = getBaraaModel(baseConn, true);

  const umnukh = await BaraaModel.findById(baraaId).lean();
  if (!umnukh) throw new Error("Бараа олдсонгүй");

  // income always positive, in baraa's native unit (хайрцаг for haire)
  const updated = await uldegdelUurchlukh(BaraaModel, baraaId, Math.abs(too));

  if (!updated) throw new Error("Бараа олдсонгүй");

  // Орлогын түүхийг тусад нь бүртгэнэ. Бүртгэл унасан ч орлого өөрөө
  // амжилттай болсон тул алдааг залгина.
  try {
    await baraaOrlogoMurBichikh(baseConn, umnukh, updated, too, tailbar, ognoo, nemelt);
  } catch (err) {
    console.error("Барааны орлогын түүх бүртгэхэд алдаа:", err);
  }

  return updated;
};

// Орлогын түүхийн жагсаалт. Барааны нэр, огнооны мужаар шүүнэ.
export const baraaOrlogiinTuukh = async (
  baiguullagiinId: string,
  barilgiinId: string,
  shuult: any,
  conn: any,
) => {
  const baseConn = ensureFsmConn(conn);
  const OrlogoModel = getBaraaOrlogoModel(baseConn, true);

  const query: any = { baiguullagiinId, barilgiinId };
  if (shuult?.baraaId) query.baraaId = shuult.baraaId;
  if (shuult?.ekhlekh || shuult?.duusakh) {
    query.ognoo = {};
    if (shuult.ekhlekh) query.ognoo.$gte = new Date(shuult.ekhlekh);
    if (shuult.duusakh) query.ognoo.$lte = new Date(shuult.duusakh);
  }

  const khyazgaar = Math.min(Number(shuult?.khyazgaar) || 200, 500);

  return await OrlogoModel.find(query)
    .sort({ ognoo: -1, createdAt: -1 })
    .limit(khyazgaar)
    .lean();
};
export const baraaZasakh = async (id: string, data: any, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  return await getBaraaModel(baseConn, true).findByIdAndUpdate(id, data, { new: true }).lean();
};

export const baraaUstgakh = async (id: string, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  return await getBaraaModel(baseConn, true).findByIdAndDelete(id);
};

export const baraaNegAvakh = async (id: string, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  return await getBaraaModel(baseConn, true).findById(id).lean();
};

export const baraaAshiglalatStats = async (baiguullagiinId: string, barilgiinId: string, startDate: Date | undefined, endDate: Date | undefined, conn: any) => {
  const baseConn = ensureFsmConn(conn);
  const TaskModel = getTaskModel(baseConn, true);
  
  const query: any = { 
    baiguullagiinId, 
    barilgiinId,
    "baraa.0": { $exists: true } 
  };

  if (startDate || endDate) {
    const dateQuery: any = {};
    if (startDate) dateQuery.$gte = startDate;
    if (endDate) dateQuery.$lte = endDate;
    query["baraa.ognoo"] = dateQuery;
  }
  
  const tasks = await TaskModel.find(query).select("baraa").lean();
  
  const stats: any = {};
  tasks.forEach((task: any) => {
    if (task.baraa) {
      task.baraa.forEach((b: any) => {
        if (startDate || endDate) {
          const entryDate = new Date(b.ognoo || task.createdAt);
          if (startDate && entryDate < startDate) return;
          if (endDate && entryDate > endDate) return;
        }

        const key = b.baraaId || b.ner;
        if (!key) return; // skip entries with no identifier

        if (!stats[key]) {
          stats[key] = {
            baraaId: b.baraaId,
            ner: b.ner,
            too: 0
          };
        }
        stats[key].too += Math.abs(Number(b.too) || 0); // ← fix: always positive
      });
    }
  });
  
  return Object.values(stats)
    .filter((s: any) => s.too > 0)  // ← fix: exclude zeros
    .sort((a: any, b: any) => b.too - a.too);
};


/**
 * Нэг баримтаар олон бараа орлогод авна. Бүх мөрийг эхлээд шалгаж (бараа
 * байгаа, тоо зөв), дараа нь мөр бүрийг baraaIncomeNemekh-ээр бичнэ —
 * мөрүүд нэг orlogiinId-аар холбогдоно.
 */
export const baraaOlonOrlogoNemekh = async (
  data: {
    murnuud: Array<{ baraaId: string; too: any; khairtsag?: any; zadgai?: any; une?: any }>;
    niiluulegchId?: string;
    niiluulegchNer?: string;
    barimtiinDugaar?: string;
    tailbar?: string;
    ognoo?: any;
    ajiltniiId?: string;
    ajiltniiNer?: string;
  },
  conn: any,
) => {
  const baseConn = ensureFsmConn(conn);
  const BaraaModel = getBaraaModel(baseConn, true);
  const murnuud = Array.isArray(data.murnuud) ? data.murnuud : [];
  if (!murnuud.length) throw new Error("Дор хаяж нэг бараа оруулна уу");

  const iduud = murnuud.map((m) => String(m.baraaId || ""));
  if (iduud.some((id) => !id)) throw new Error("Бараа сонгоогүй мөр байна");
  const baraanuud = await BaraaModel.find({ _id: { $in: iduud } }).select("_id").lean();
  const baigaa = new Set(baraanuud.map((b: any) => String(b._id)));
  const oldsongui = iduud.find((id) => !baigaa.has(id));
  if (oldsongui) throw new Error("Бараа олдсонгүй");
  murnuud.forEach((m, i) => {
    if (!(Number(m.too) > 0)) throw new Error(`${i + 1}-р мөрийн тоо хэмжээ буруу байна`);
  });

  const orlogiinId = new (require("mongoose").Types.ObjectId)().toString();
  const ur: any[] = [];
  for (const m of murnuud) {
    const une = m.une !== undefined && m.une !== null && m.une !== "" ? Number(m.une) : undefined;
    ur.push(
      await baraaIncomeNemekh(String(m.baraaId), Number(m.too), data.tailbar || "", data.ognoo, baseConn, {
        khairtsag: m.khairtsag,
        zadgai: m.zadgai,
        orlogiinId,
        ...(une !== undefined ? { une } : {}),
        ...(data.ajiltniiId ? { ajiltniiId: data.ajiltniiId } : {}),
        ...(data.ajiltniiNer ? { ajiltniiNer: data.ajiltniiNer } : {}),
        ...(data.niiluulegchId ? { niiluulegchId: data.niiluulegchId } : {}),
        ...(data.niiluulegchNer ? { niiluulegchNer: data.niiluulegchNer } : {}),
        ...(data.barimtiinDugaar ? { barimtiinDugaar: data.barimtiinDugaar } : {}),
      }),
    );
  }
  return { orlogiinId, baraanuud: ur };
};
