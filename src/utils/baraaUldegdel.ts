// Барааны үлдэгдлийг бутархай (кг, литр, хайрцгийн хэсэг) тоогоор өөрчлөхөд
// хөвөгч таслалын алдаа (1.1 - 0.3 = 0.8000000000000002) хуримтлагддаг байсан.
// Энд $inc хийсний дараа үр дүнг бөөрөнхийлж хадгална.

// Хайрцагтай бараанд 1/3 гэх мэт хуваалт гардаг тул 6 оронтой нарийвчлал.
export const OLON_ORON = 6;

export const tooBokhruulakh = (v: any, oron = OLON_ORON): number => {
  const n = Number(v) || 0;
  const k = 10 ** oron;
  return Math.round(n * k) / k;
};

/**
 * `uldegdel`-ийг `zuruu`-гаар өөрчилж (эерэг = орлого, сөрөг = зарлага),
 * үр дүнг бөөрөнхийлнө. Шинэчлэгдсэн документыг буцаана.
 */
export const uldegdelUurchlukh = async (BaraaModel: any, baraaId: any, zuruu: number) => {
  const delta = tooBokhruulakh(zuruu);
  const doc = await BaraaModel.findByIdAndUpdate(
    baraaId,
    { $inc: { uldegdel: delta } },
    { new: true },
  ).lean();
  if (!doc) return doc;

  const tsever = tooBokhruulakh(doc.uldegdel);
  if (tsever !== doc.uldegdel) {
    // Зэрэг өөр өөрчлөлт орсон бол дарахгүйн тулд одоогийн утгатай таарвал л солино.
    await BaraaModel.updateOne(
      { _id: doc._id, uldegdel: doc.uldegdel },
      { $set: { uldegdel: tsever } },
    );
    doc.uldegdel = tsever;
  }
  return doc;
};
