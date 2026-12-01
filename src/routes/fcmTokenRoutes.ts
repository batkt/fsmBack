import { Router, Request, Response } from "express";
import crypto from "crypto";
import { sendPushNotificationToUsers } from "../services/fcmService";
import {
  registerToken,
  getTokens,
  deactivateToken,
  removeToken
} from "../controllers/fcmTokenController";

const router = Router();

// Register/update FCM token (works without auth - just needs ajiltniiId)
router.post("/fcm/register", registerToken);

// Get user's FCM tokens (optional auth - can use query param)
router.get("/fcm/tokens", getTokens);

// Deactivate FCM token
router.put("/fcm/deactivate", deactivateToken);

// Remove FCM token
router.delete("/fcm/token/:token", removeToken);

// irtsBack → шинэ хүсэлт ирэхэд батлах эрхтэй ажилтнуудад push.
// Хоёр сервер ижил IRTS_PUSH_KEY-тэй байх ёстой (тохируулаагүй бол хаалттай).
router.post("/fcm/irtsMedegdel", async (req: Request, res: Response) => {
  const key = process.env.IRTS_PUSH_KEY || "";
  const irsen = String(req.headers["x-irts-push-key"] || "");
  const zuv =
    key.length > 0 &&
    irsen.length === key.length &&
    crypto.timingSafeEqual(Buffer.from(irsen), Buffer.from(key));
  if (!zuv) return res.status(401).json({ success: false, message: "Unauthorized" });

  const { ajiltniiIduud, title, body, data } = req.body || {};
  if (!Array.isArray(ajiltniiIduud) || ajiltniiIduud.length === 0 || !title) {
    return res.status(400).json({ success: false, message: "ajiltniiIduud, title шаардлагатай" });
  }
  try {
    const result = await sendPushNotificationToUsers(
      ajiltniiIduud.map(String).slice(0, 500),
      { title: String(title), body: String(body || ""), data },
    );
    res.json({ ...result, success: true });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e?.message || "Push алдаа" });
  }
});

export default router;
