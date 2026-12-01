/**
 * Монголын цагийн бүс (UTC+8, зуны цаггүй) дээр өдрийн тооцоо хийх туслахууд.
 * Сервер UTC дээр ажилладаг тул Date#setHours / getDate / getDay ашиглавал
 * өдрийн хил 08:00 (Монголын цагаар) дээр тасарч, нэг өдрийн даалгавар хоёр
 * өдөрт харагдана. Тиймээс өдрийн бүх тооцоог энд хийнэ.
 */
const MGL_OFFSET_MS = 8 * 60 * 60 * 1000;

export type MglKhesguud = {
  on: number;
  sar: number; // 0-11
  udur: number;
  garag: number; // 0 = Ням
  tsag: number;
  minut: number;
  sekund: number;
  ms: number;
};

export const mglKhesguud = (d: Date | string | number): MglKhesguud => {
  const x = new Date(new Date(d).getTime() + MGL_OFFSET_MS);
  return {
    on: x.getUTCFullYear(),
    sar: x.getUTCMonth(),
    udur: x.getUTCDate(),
    garag: x.getUTCDay(),
    tsag: x.getUTCHours(),
    minut: x.getUTCMinutes(),
    sekund: x.getUTCSeconds(),
    ms: x.getUTCMilliseconds(),
  };
};

/** Монголын цагаар өгөгдсөн хэсгүүдээс Date үүсгэнэ (Date.UTC шиг overflow-г зөвшөөрнө). */
export const mglOgnoo = (
  on: number,
  sar: number,
  udur: number,
  tsag = 0,
  minut = 0,
  sekund = 0,
  ms = 0
): Date => new Date(Date.UTC(on, sar, udur, tsag, minut, sekund, ms) - MGL_OFFSET_MS);

/** Монголын цагаар тухайн өдрийн 00:00:00.000 */
export const mglUdriinEkhlel = (d: Date | string | number): Date => {
  const p = mglKhesguud(d);
  return mglOgnoo(p.on, p.sar, p.udur);
};

/** Монголын цагаар тухайн өдрийн 23:59:59.999 */
export const mglUdriinTugsgul = (d: Date | string | number): Date => {
  const p = mglKhesguud(d);
  return mglOgnoo(p.on, p.sar, p.udur, 23, 59, 59, 999);
};

/** Монголын цагаар нэг өдөр эсэх */
export const mglIjilUdur = (a: Date | string | number, b: Date | string | number): boolean =>
  mglUdriinEkhlel(a).getTime() === mglUdriinEkhlel(b).getTime();
