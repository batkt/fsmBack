import { Router } from "express";
import { getNiiluulegchid, createNiiluulegch } from "../controllers/niiluulegchController";
import { authMiddleware } from "../middlewares/auth";
import { validateFSMAccess } from "../middlewares/fsmAccess";

const router = Router();

router.get("/niiluulegch", authMiddleware, getNiiluulegchid);
router.post("/niiluulegch", authMiddleware, validateFSMAccess, createNiiluulegch);

export default router;
