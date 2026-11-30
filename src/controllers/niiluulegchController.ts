import { Response } from "express";
import { ensureFsmConn, getFsmConnFromReq } from "../utils/fsmConn";

const getNiiluulegchModel = require("../models/niiluulegch");

const model = (req: any) => getNiiluulegchModel(ensureFsmConn(getFsmConnFromReq(req)), true);
const baiguullagaAvakh = (req: any) => req.ajiltan?.baiguullagiinId || req.query.baiguullagiinId || req.body?.baiguullagiinId;

export const getNiiluulegchid = async (req: any, res: Response, next: any) => {
  try {
    const baiguullagiinId = baiguullagaAvakh(req);
    if (!baiguullagiinId) return res.status(400).json({ success: false, message: "Байгууллага шаардлагатай" });
    const jagsaalt = await model(req).find({ baiguullagiinId }).sort({ ner: 1 }).lean();
    res.json({ success: true, data: jagsaalt });
  } catch (err) {
    next(err);
  }
};

export const createNiiluulegch = async (req: any, res: Response, next: any) => {
  try {
    const baiguullagiinId = baiguullagaAvakh(req);
    const ner = String(req.body?.ner || "").trim();
    if (!baiguullagiinId) return res.status(400).json({ success: false, message: "Байгууллага шаардлагатай" });
    if (!ner) return res.status(400).json({ success: false, message: "Нийлүүлэгчийн нэр оруулна уу" });
    const Model = model(req);
    const davkhar = await Model.findOne({
      baiguullagiinId,
      ner: { $regex: `^${ner.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
    }).lean();
    if (davkhar) return res.status(409).json({ success: false, message: `"${ner}" нийлүүлэгч бүртгэлтэй байна`, data: davkhar });
    const shine = await Model.create({
      ner,
      utas: req.body?.utas || "",
      register: req.body?.register || "",
      tailbar: req.body?.tailbar || "",
      baiguullagiinId,
      barilgiinId: req.body?.barilgiinId,
    });
    res.status(201).json({ success: true, data: shine });
  } catch (err) {
    next(err);
  }
};
