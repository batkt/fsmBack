const mongoose = require("mongoose");
const Schema = mongoose.Schema;

mongoose.pluralize(null);

const taskSchema = new Schema(
  {
    projectId: { type: String, required: true },
    taskId: { type: String, unique: true }, 
    ner: { type: String, required: true },
    tailbar: { type: String },
    zereglel: {
      type: String,
      enum: ["nen yaraltai", "yaraltai", "engiin", "baga"],
      default: "engiin"
    },
    tuluv: {
      type: String,
      enum: ["shine", "khiigdej bui", "duussan", "khugatsaa khetersen"],
      default: "shine"
    },
    hariutsagchId: { type: String },
    ajiltnuud: [{ type: String }],  
    ekhlekhTsag: { type: Date },
    duusakhTsag: { type: Date },
    ekhlekhMinute: { type: Number }, // Start minute (0-1439, minutes from midnight)
    duusakhMinute: { type: Number }, // End minute (0-1439, minutes from midnight)
    khugatsaaDuusakhOgnoo: { type: Date },
    ekhlekhOgnoo: { type: Date },
    duusakhOgnoo: { type: Date },
    isLoop: { type: Boolean, default: false },
    isDay: { type: Boolean, default: false },
    loopWeekdaysOnly: { type: Boolean, default: false },
    // Time tracking for each employee (ajiltan) - how much time each employee spent on this task
    ajiltanTsag: [{
      ajiltniiId: { type: String, required: true }, // Employee ID
      ekhlekhTsag: { type: Date, required: true },  // When they started working
      duusakhTsag: { type: Date },                  // When they finished (optional if still working)
      tsagMinute: { type: Number },                 // Total time spent in minutes (calculated or manual)
      tailbar: { type: String },                    // Optional note about what they did
      ognoo: { type: Date, default: Date.now }      // When this time entry was recorded
    }],
    // Baraa usage for this task (what items were used and how many)
    baraa: [{
      baraaId: { type: String }, // Reference to baraa._id
      ner: { type: String },                     // Snapshot of item name
      negj: { type: String },                    // Snapshot of unit (e.g. shirheg, litr)
      too: { type: Number },                     // Quantity used for this task
      une: { type: Number },                     // Unit price at time of usage
      niitUne: { type: Number },                 // Calculated total price (too * une)
      tailbar: { type: String },                 // Optional note/description
      type: { type: String },                    // Material category type (e.g. tseverlegch)
      ognoo: { type: Date, default: Date.now }   // When this usage was recorded
    }],
    // Images provided by the assigned user (hariutsagch)
    hariutsagchZurag: [{
      zamNer: { type: String },
      fileNer: { type: String },
      khemjee: { type: Number },
      turul: { type: String },
      ognoo: { type: Date, default: Date.now },
      ajiltniiId: { type: String }, // Who uploaded this image
      ajiltniiNer: { type: String }, // Name of uploader
      tailbar: { type: String }, // Description/text for the image
      garchig: { type: String } // Title for the image
    }],
    // Images provided by employees (ajiltan)
    ajiltanZurag: [{
      zamNer: { type: String },
      fileNer: { type: String },
      khemjee: { type: Number },
      turul: { type: String },
      ognoo: { type: Date, default: Date.now },
      ajiltniiId: { type: String }, // Who uploaded this image
      ajiltniiNer: { type: String }, // Name of uploader
      tailbar: { type: String }, // Description/text for the image
      garchig: { type: String } // Title for the image
    }],
    // Legacy field - kept for backward compatibility (deprecated)
    zurag: [{
      zamNer: { type: String },
      fileNer: { type: String },
      khemjee: { type: Number },
      turul: { type: String },
      ognoo: { type: Date, default: Date.now }
    }],
    baiguullagiinId: { type: String, required: true },
    barilgiinId: { type: String, required: true },
    color: { type: String },
    bairshil: { type: String }, // Location/address
    davkhar: { type: String }, // Floor number
  
    onooson: { type: Number, min: 0, max: 10, default: null },
    onoosonTailbar: { type: String },          
    onoosonOgnoo: { type: Date },              
    onoosonAdminId: { type: String },

    uilchluulegchOnooson: { type: Number, min: 0, max: 10, default: null },
    uilchluulegchOnoosonTailbar: { type: String },
    uilchluulegchOnoosonOgnoo: { type: Date },
    uilchluulegchId: { type: String },

    niitOnooson: { type: Number, min: 0, max: 10, default: null },
    // Төлөвлөгөө оруулахад тохируулсан оноо: даалгавар дуусахад хугацаанаас
    // хамааран onooson-д автоматаар тавигдана (менежер дараа нь засаж болно).
    onTimeScore: { type: Number, min: 0, max: 10 },
    overdueScore: { type: Number, min: 0, max: 10 },
    onoosonAutoEsekh: { type: Boolean, default: false },

    duussanOgnoo: { type: Date },

    // Даалгаврыг үүсгэсэн ажилтан — дуусахад мэдэгдэл авна.
    uusgesenAjiltniiId: { type: String },
    // "Хугацаа дуусахад N мин үлдлээ" сануулга нэг л удаа очно. Хугацаа
    // өөрчлөгдвөл taskService дахин false болгоно.
    duusakhSanuulgaIlgeesen: { type: Boolean, default: false }
  },
  {
    timestamps: true
  }
);

taskSchema.index({ baiguullagiinId: 1, barilgiinId: 1, projectId: 1 });
taskSchema.index({ projectId: 1, tuluv: 1 });
taskSchema.index({ hariutsagchId: 1, tuluv: 1 });
taskSchema.index({ zereglel: 1 });

module.exports = function a(conn: any, connectFSM = true, modelName = "task") {
  if (!conn || !conn.kholbolt)
    throw new Error("Холболтын мэдээлэл заавал бөглөх шаардлагатай!");
  
  const fsmConn = connectFSM && conn.kholboltFSM ? conn.kholboltFSM : conn.kholbolt;

  return fsmConn.models[modelName] || fsmConn.model(modelName, taskSchema);
};
