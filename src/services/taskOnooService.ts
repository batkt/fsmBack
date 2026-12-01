import { ensureFsmConn } from "../utils/fsmConn";
import { kpiShineelekh } from "./kpiService";
import { mglUdriinTugsgul } from "../utils/mglTsag";

const getTaskModel = require("../models/task");
const getProjectModel = require("../models/project");

/** Даалгаврын эцсийн хугацаа (taskStatusService.getTaskStatusByTime-тай ижил дүрэм) */
export const daalgavriinKhugatsaa = (task: any): Date | null => {
  if (task.duusakhTsag && !task.isLoop && !task.isDay) return new Date(task.duusakhTsag);
  if (task.duusakhOgnoo && (task.isLoop || task.isDay)) {
    return mglUdriinTugsgul(task.duusakhOgnoo);
  }
  if (task.duusakhTsag) return new Date(task.duusakhTsag);
  if (task.khugatsaaDuusakhOgnoo) return new Date(task.khugatsaaDuusakhOgnoo);
  return null;
};

export const khugatsaaKhetersenEsekh = (task: any): boolean => {
  const khugatsaa = daalgavriinKhugatsaa(task);
  if (!khugatsaa) return false;
  const duussan = new Date(task.duussanOgnoo || Date.now());
  return duussan.getTime() > khugatsaa.getTime();
};

const daalgavriinAjiltnuud = (task: any): string[] => {
  const set = new Set<string>();
  if (task.hariutsagchId) set.add(String(task.hariutsagchId));
  (task.ajiltnuud || []).forEach((id: string) => id && set.add(String(id)));
  return Array.from(set);
};

/** Даалгаврын ажилтнуудын KPI-г дахин тооцож socket-оор мэдэгдэнэ */
export const daalgavriinKpiShinechlekh = async (task: any, conn: any) => {
  const { emitToRoom } = require("../utils/socket");
  for (const userId of daalgavriinAjiltnuud(task)) {
    try {
      const kpi = await kpiShineelekh(userId, task.baiguullagiinId, conn);
      emitToRoom(`baiguullaga_${task.baiguullagiinId}`, "kpi_updated", { userId, ...kpi });
    } catch (err) {
      console.error(`[TaskOnoo] KPI шинэчлэхэд алдаа (${userId}):`, err);
    }
  }
};

/**
 * Даалгавар дуусахад дуудна:
 *  1. Төлөвлөгөөнд тохируулсан онооноос (onTimeScore / overdueScore) хугацаанд
 *     нь дууссан эсэхээр нь оноо автоматаар тавьж, KPI-г шинэчилнэ. Менежер
 *     гараар оноо өгсөн бол дарж бичихгүй.
 *  2. Менежерт (төслийн удирдагч, эс бөгөөс хариуцагч) "оноо өгөх" мэдэгдэл
 *     илгээнэ — мэдэгдэл дээр дарж оноог шууд өгнө/засна.
 */
export const duussanDaalgavarOnooKhiiye = async (
  taskId: string,
  conn: any,
  duusgasanAjiltniiId?: string,
) => {
  const baseConn = ensureFsmConn(conn);
  const Task = getTaskModel(baseConn, true);
  let task = await Task.findById(taskId).lean();
  if (!task || task.tuluv !== "duussan") return null;

  const khetersen = khugatsaaKhetersenEsekh(task);
  const tokhirgoo = khetersen ? task.overdueScore : task.onTimeScore;
  let autoOnoo: number | null = null;

  if (task.onooson == null && tokhirgoo != null && !isNaN(Number(tokhirgoo))) {
    autoOnoo = Math.min(10, Math.max(0, Math.round(Number(tokhirgoo) * 10) / 10));
    const niitOnooson =
      task.uilchluulegchOnooson != null
        ? (autoOnoo + Number(task.uilchluulegchOnooson)) / 2
        : autoOnoo;
    task = await Task.findByIdAndUpdate(
      taskId,
      {
        $set: {
          onooson: autoOnoo,
          onoosonTailbar: khetersen
            ? "Автомат: хугацаа хэтэрч дууссан"
            : "Автомат: хугацаандаа дууссан",
          onoosonOgnoo: new Date(),
          onoosonAutoEsekh: true,
          niitOnooson,
        },
      },
      { new: true },
    ).lean();
    await daalgavriinKpiShinechlekh(task, baseConn);
  }

  // Менежерт мэдэгдэл
  try {
    const { emitToRoom } = require("../utils/socket");
    const { medegdelUusgekh } = require("./medegdelService");
    let udirdagchId: string | undefined;
    try {
      const project = await getProjectModel(baseConn, true).findById(task.projectId).select("udirdagchId").lean();
      udirdagchId = project?.udirdagchId;
    } catch {
      udirdagchId = undefined;
    }
    const menejeruud = new Set<string>();
    if (udirdagchId) menejeruud.add(String(udirdagchId));
    else if (task.hariutsagchId) menejeruud.add(String(task.hariutsagchId));
    if (duusgasanAjiltniiId) menejeruud.delete(String(duusgasanAjiltniiId));

    const khugatsaaTekst = khetersen ? "хугацаа хэтэрч" : "хугацаандаа";
    for (const menejerId of menejeruud) {
      const notification = await medegdelUusgekh(
        {
          ajiltniiId: menejerId,
          baiguullagiinId: task.baiguullagiinId,
          barilgiinId: task.barilgiinId,
          projectId: task.projectId,
          taskId: String(task._id),
          turul: "taskOnooOgokh",
          title:
            autoOnoo != null
              ? `Даалгавар дууссан · автомат ${autoOnoo}/10 оноо`
              : "Даалгавар дууссан · оноо өгнө үү",
          message: `${task.ner} (${task.taskId}) ${khugatsaaTekst} дууслаа. ${
            autoOnoo != null ? "Дарж оноог засах боломжтой." : "Дарж оноо өгнө үү."
          }`,
          object: { _id: task._id, ner: task.ner, taskId: task.taskId, khetersen, autoOnoo },
        },
        baseConn,
      );
      emitToRoom(`user_${menejerId}`, "new_notification", notification);
    }
  } catch (err) {
    console.error("[TaskOnoo] Менежерт мэдэгдэл илгээхэд алдаа:", err);
  }

  return { autoOnoo, khetersen };
};
