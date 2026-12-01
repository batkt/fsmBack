import { Response } from "express";
import {
  projectJagsaalt,
  projectUusgekh,
  projectZasakh,
  projectUstgakh,
  projectNegAvakh,
} from "../services/projectService";
import { fsmZassanBarimtBurtgekh } from "../services/zassanBarimtService";
import { getFsmConnFromReq } from "../utils/fsmConn";

export const getProjects = async (req: any, res: Response, next: any) => {
  try {
    const query: any = {};
    const bid = req.ajiltan?.baiguullagiinId || req.query.baiguullagiinId;
    
    // Filter by FSM authorized baiguullagiinIds
    const authorizedIds = req.fsmAuthorizedIds || [];
    if (authorizedIds.length > 0) {
      if (bid && authorizedIds.includes(bid)) {
        query.baiguullagiinId = bid;
      } else if (!bid) {
        // If no specific bid requested, only show authorized companies
        query.baiguullagiinId = { $in: authorizedIds };
      } else {
        // Requested bid is not authorized, return empty
        return res.json({ success: true, data: [] });
      }
    } else if (bid) {
      query.baiguullagiinId = bid;
    }

    if (req.query.tuluv) query.tuluv = req.query.tuluv;
    if (req.query.barilgiinId) query.barilgiinId = req.query.barilgiinId;
    if (req.query.uilchluulegchId) query.uilchluulegchId = req.query.uilchluulegchId;


    // Only filter by employee if explicitly requested via query parameter
    // Don't automatically filter by authenticated user to allow broader queries
    if (req.query.ajiltniiId) {
      query.$or = [
        { udirdagchId: req.query.ajiltniiId },
        { ajiltnuud: req.query.ajiltniiId }
      ];
    }

    const projects = await projectJagsaalt(query, getFsmConnFromReq(req));
    res.json({ success: true, data: projects });
  } catch (err) {
    next(err);
  }
};

export const getProject = async (req: any, res: Response, next: any) => {
  try {
    const project = await projectNegAvakh(req.params.id, getFsmConnFromReq(req));
    if (!project) return res.status(404).json({ success: false, message: "Төсөл олдсонгүй" });
    
    // Check if project's baiguullagiinId has FSM access
    const authorizedIds = req.fsmAuthorizedIds || [];
    if (authorizedIds.length > 0 && project.baiguullagiinId && !authorizedIds.includes(project.baiguullagiinId)) {
      return res.status(403).json({ success: false, message: "Төсөл олдсонгүй" });
    }
    
    res.json({ success: true, data: project });
  } catch (err) {
    next(err);
  }
};

export const createProject = async (req: any, res: Response, next: any) => {
  try {
    const bid = req.ajiltan?.baiguullagiinId || req.body.baiguullagiinId || req.validatedBaiguullagiinId;
    const data = {
      ...req.body,
      ...(bid && { baiguullagiinId: bid })
    };
    const project = await projectUusgekh(data, getFsmConnFromReq(req));

    // Automatically create a chat message
    const { chatUusgekh }: any = require("../services/chatService");
    const { emitToRoom }: any = require("../utils/socket");
    
    const initialMessage = await chatUusgekh({
      projectId: project._id,
      ajiltniiId: req.ajiltan?.id || "system",
      ajiltniiNer: req.ajiltan?.ner || "System",
      medeelel: `Шинэ төсөл үүсгэгдлээ: ${project.ner}`,
      turul: "text",
      baiguullagiinId: project.baiguullagiinId,
      barilgiinId: project.barilgiinId
    }, getFsmConnFromReq(req));

    emitToRoom(`project_${project._id}`, "new_message", initialMessage);
    
    // Emit project creation event to project room and organization-wide
    emitToRoom(`project_${project._id}`, "project_created", project);
    if (project.barilgiinId) {
      emitToRoom(`barilga_${project.barilgiinId}`, "project_created", project);
    }

    // Create notifications for project members
    const { medegdelUusgekh }: any = require("../services/medegdelService");
    const notifications: any[] = [];
    // Төсөл үүсгэсэн хүнд өөрийнх нь үйлдлийн мэдэгдэл илгээхгүй (вэб дээр
    // "амжилттай нэмэгдлээ" toast аль хэдийн гардаг — давхар харагдаж байсан)
    const uusgegchId = String(req.ajiltan?.id || req.ajiltan?._id || "");

    // Notify project manager
    if (project.udirdagchId && String(project.udirdagchId) !== uusgegchId) {
      const notif = await medegdelUusgekh({
        ajiltniiId: project.udirdagchId,
        baiguullagiinId: project.baiguullagiinId,
        barilgiinId: project.barilgiinId,
        projectId: project._id.toString(),
        turul: "projectCreated",
        title: "Шинэ төсөл",
        message: `${project.ner} төсөл үүсгэгдлээ`,
        object: project
      }, getFsmConnFromReq(req));
      notifications.push(notif);
      emitToRoom(`user_${project.udirdagchId}`, "new_notification", notif);
    }

    // Notify project members
    if (project.ajiltnuud && Array.isArray(project.ajiltnuud)) {
      for (const ajiltniiId of project.ajiltnuud) {
        if (ajiltniiId !== project.udirdagchId && String(ajiltniiId) !== uusgegchId) {
          const notif = await medegdelUusgekh({
            ajiltniiId: ajiltniiId,
            baiguullagiinId: project.baiguullagiinId,
            barilgiinId: project.barilgiinId,
            projectId: project._id.toString(),
            turul: "projectCreated",
            title: "Шинэ төсөл",
            message: `${project.ner} төсөлд танд хандалт олгогдлоо`,
            object: project
          }, getFsmConnFromReq(req));
          notifications.push(notif);
          emitToRoom(`user_${ajiltniiId}`, "new_notification", notif);
        }
      }
    }


    if (project.uilchluulegchId) {
      try {
        const { kpiShineelekhUilchluulegch } = require("../services/kpiService");
        await kpiShineelekhUilchluulegch(project.uilchluulegchId, getFsmConnFromReq(req));
      } catch (err) {
        console.error("Failed to refresh client KPI:", err);
      }
    }

    res.status(201).json({ success: true, data: project });
  } catch (err) {
    next(err);
  }
};

export const updateProject = async (req: any, res: Response, next: any) => {
  try {
    // Зассан түүхийг бичихийн тулд хуучин утгыг өмнө нь авна. Алдааг нь
    // залгичихвал засвар хэвийн хадгалагдаад түүх нь чимээгүй үлддэг.
    const khuuchinProject = await projectNegAvakh(
      req.params.id,
      getFsmConnFromReq(req),
    ).catch((err: any) => {
      console.error("[zassanBarimt] Төлөвлөгөөний хуучин утга уншигдсангүй:", err?.message);
      return null;
    });

    const project = await projectZasakh(req.params.id, req.body, getFsmConnFromReq(req));
    if (!project) return res.status(404).json({ success: false, message: "Төсөл олдсонгүй" });


    await fsmZassanBarimtBurtgekh({
      khuuchin: khuuchinProject,
      shine: project,
      classType: "FsmProject",
      ajiltniiId: req.ajiltan?.id,
      ajiltniiNer: req.ajiltan?.ner,
      conn: getFsmConnFromReq(req),
      shaltgaan: req.body?.shaltgaan,
    });

    // Emit project update event
    const { emitToRoom }: any = require("../utils/socket");
    emitToRoom(`project_${project._id}`, "project_updated", project);
    if (project.barilgiinId) {
      emitToRoom(`barilga_${project.barilgiinId}`, "project_updated", project);
    }

    // Log history if completed
    if (req.body.tuluv === "duussan") {
      const { taskTuukhUusgekh }: any = require("../services/taskTuukhService");
      await taskTuukhUusgekh({
        projectId: project._id,
        ner: project.ner,
        baiguullagiinId: project.baiguullagiinId,
        barilgiinId: project.barilgiinId,
        ajiltniiId: req.ajiltan?.id,
        ajiltniiNer: req.ajiltan?.ner,
        uildel: "completed",
        turul: "milestone"
      }, getFsmConnFromReq(req));
    }

    // Refresh client KPI if assignment exists
    if (project.uilchluulegchId) {
      try {
        const { kpiShineelekhUilchluulegch } = require("../services/kpiService");
        const stats = await kpiShineelekhUilchluulegch(project.uilchluulegchId, getFsmConnFromReq(req));
        
        const { emitToRoom } = require("../utils/socket");
        emitToRoom(`barilga_${project.barilgiinId}`, "client_kpi_updated", {
          uilchluulegchId: project.uilchluulegchId,
          ...stats
        });
      } catch (err) {
        console.error("Failed to refresh client KPI:", err);
      }
    }

    res.json({ success: true, data: project });
  } catch (err) {
    next(err);
  }
};

export const deleteProject = async (req: any, res: Response, next: any) => {
  try {
    const getTaskModel = require("../models/task");
    
    const conn = getFsmConnFromReq(req);
    const TaskModel = getTaskModel(conn, true);

    // Find tasks before deleting project to know which workers' KPIs to refresh
    const tasks = await TaskModel.find({ projectId: req.params.id }).select("hariutsagchId ajiltnuud").lean();
    
    const workersToUpdate = new Set<string>();
    tasks.forEach((t: any) => {
      if (t.hariutsagchId) workersToUpdate.add(t.hariutsagchId);
      if (t.ajiltnuud && Array.isArray(t.ajiltnuud)) {
        t.ajiltnuud.forEach((id: string) => workersToUpdate.add(id));
      }
    });

    const project = await projectUstgakh(req.params.id, getFsmConnFromReq(req));
    if (!project) return res.status(404).json({ success: false, message: "Төсөл олдсонгүй" });

    // Delete tasks of this project since project is deleted
    await TaskModel.deleteMany({ projectId: req.params.id });

    const { kpiShineelekh, kpiShineelekhUilchluulegch } = require("../services/kpiService");
    const { emitToRoom } = require("../utils/socket");

    // Refresh client KPI
    if (project.uilchluulegchId) {
      try {
        const stats = await kpiShineelekhUilchluulegch(project.uilchluulegchId, getFsmConnFromReq(req));
        emitToRoom(`barilga_${project.barilgiinId}`, "client_kpi_updated", {
          uilchluulegchId: project.uilchluulegchId,
          ...stats
        });
      } catch (err) {
        console.error("Failed to refresh client KPI:", err);
      }
    }

    // Refresh worker KPIs
    for (const workerId of workersToUpdate) {
      try {
        const stats = await kpiShineelekh(workerId, project.baiguullagiinId, getFsmConnFromReq(req));
        emitToRoom(`baiguullaga_${project.baiguullagiinId}`, "kpi_updated", {
          userId: workerId,
          ...stats
        });
      } catch (err) {
        console.error(`Failed to refresh worker KPI for ${workerId}:`, err);
      }
    }

    // Төсөл болон түүний ажлууд устсаныг апп/вебд шууд мэдэгдэнэ
    const ustgasanTosol = { _id: String(project._id), projectId: String(project._id), barilgiinId: project.barilgiinId };
    emitToRoom(`project_${project._id}`, "project_deleted", ustgasanTosol);
    if (project.barilgiinId) emitToRoom(`barilga_${project.barilgiinId}`, "project_deleted", ustgasanTosol);
    for (const t of tasks as any[]) {
      const ustgasan = { taskId: String(t._id), _id: String(t._id), projectId: String(project._id), barilgiinId: project.barilgiinId };
      if (project.barilgiinId) emitToRoom(`barilga_${project.barilgiinId}`, "task_deleted", ustgasan);
    }

    res.json({ success: true, message: "Төсөл амжилттай устгагдлаа" });
  } catch (err) {
    next(err);
  }
};
