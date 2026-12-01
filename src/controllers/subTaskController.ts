import { Response } from "express";
import {
  subTaskJagsaalt,
  subTaskUusgekh,
  subTaskZasakh,
  subTaskUstgakh,
  subTaskNegAvakh,
} from "../services/subTaskService";
import { getFsmConnFromReq } from "../utils/fsmConn";
import { fsmZassanBarimtBurtgekh } from "../services/zassanBarimtService";
import { taskNegAvakh } from "../services/taskService";
import { emitToRoom } from "../utils/socket";

// Дэд даалгавар өөрчлөгдөхөд эх ажлыг "task_updated"-ээр дахин цацна - апп,
// вебийн дэлгэцүүд энэ дохиог аль хэдийн сонсдог тул шууд шинэчлэгдэнэ.
async function ekhAjilTsatsakh(taskId: any, conn: any) {
  if (!taskId) return;
  try {
    const task: any = await taskNegAvakh(String(taskId), conn);
    if (!task) return;
    emitToRoom(`project_${task.projectId}`, "task_updated", task);
    emitToRoom(`task_${task._id}`, "task_updated", task);
    if (task.barilgiinId) emitToRoom(`barilga_${task.barilgiinId}`, "task_updated", task);
  } catch (err) {
    console.error("[SubTask] эх ажлыг цацаж чадсангүй:", err);
  }
}

export const getSubTasks = async (req: any, res: Response, next: any) => {
  try {
    const query: any = {};
    const bid = req.ajiltan?.baiguullagiinId || req.query.baiguullagiinId;
    if (bid) query.baiguullagiinId = bid;
    
    if (req.query.taskId) query.taskId = req.query.taskId;
    if (req.query.projectId) query.projectId = req.query.projectId;

    const list = await subTaskJagsaalt(query, getFsmConnFromReq(req));
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
};

export const getSubTask = async (req: any, res: Response, next: any) => {
  try {
    const item = await subTaskNegAvakh(req.params.id, getFsmConnFromReq(req));
    if (!item) return res.status(404).json({ success: false, message: "Дэд даалгавар олдсонгүй" });
    res.json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
};

export const createSubTask = async (req: any, res: Response, next: any) => {
  try {
    const bid = req.ajiltan?.baiguullagiinId || req.body.baiguullagiinId;
    const data = {
      ...req.body,
      ...(bid && { baiguullagiinId: bid })
    };
    const item: any = await subTaskUusgekh(data, getFsmConnFromReq(req));
    res.status(201).json({ success: true, data: item });
    ekhAjilTsatsakh(item?.taskId, getFsmConnFromReq(req));
  } catch (err) {
    next(err);
  }
};

export const updateSubTask = async (req: any, res: Response, next: any) => {
  try {
    // Зассан түүх бичихийн тулд хуучин утгыг өмнө нь авна.
    const khuuchinSubTask = await subTaskNegAvakh(req.params.id, getFsmConnFromReq(req));

    const item = await subTaskZasakh(req.params.id, req.body, getFsmConnFromReq(req));
    if (!item) return res.status(404).json({ success: false, message: "Дэд даалгавар олдсонгүй" });

    await fsmZassanBarimtBurtgekh({
      khuuchin: khuuchinSubTask,
      shine: item,
      classType: "FsmSubTask",
      ajiltniiId: req.ajiltan?.id,
      ajiltniiNer: req.ajiltan?.ner,
      conn: getFsmConnFromReq(req),
      shaltgaan: req.body?.shaltgaan,
    });
    res.json({ success: true, data: item });
    ekhAjilTsatsakh((item as any)?.taskId, getFsmConnFromReq(req));
  } catch (err) {
    next(err);
  }
};

export const deleteSubTask = async (req: any, res: Response, next: any) => {
  try {
    const ustgakhSubTask: any = await subTaskNegAvakh(req.params.id, getFsmConnFromReq(req));
    await subTaskUstgakh(req.params.id, getFsmConnFromReq(req));
    res.json({ success: true, message: "Дэд даалгавар амжилттай устгагдлаа" });
    ekhAjilTsatsakh(ustgakhSubTask?.taskId, getFsmConnFromReq(req));
  } catch (err) {
    next(err);
  }
};
