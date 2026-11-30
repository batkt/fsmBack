const mongoose = require("mongoose");
const Schema = mongoose.Schema;

mongoose.pluralize(null);

// Барааны нийлүүлэгч — орлого бүртгэхэд сонгоно (байгууллагын хэмжээнд).
const niiluulegchSchema = new Schema(
  {
    ner: { type: String, required: true, trim: true },
    utas: { type: String, default: "" },
    register: { type: String, default: "" },
    tailbar: { type: String, default: "" },
    baiguullagiinId: { type: String, required: true },
    barilgiinId: { type: String },
  },
  { timestamps: true },
);

niiluulegchSchema.index({ baiguullagiinId: 1, ner: 1 });

module.exports = function a(conn: any, connectFSM = true, modelName = "niiluulegch") {
  if (!conn || !conn.kholbolt)
    throw new Error("Холболтын мэдээлэл заавал бөглөх шаардлагатай!");
  const fsmConn = connectFSM && conn.kholboltFSM ? conn.kholboltFSM : conn.kholbolt;
  return fsmConn.models[modelName] || fsmConn.model(modelName, niiluulegchSchema);
};
