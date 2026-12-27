/* كلمات المرور ورموز الجلسات */
import { Bad, latin } from './schema.ts';

const ROUNDS = 600000;
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const bytes = (h: string) => new Uint8Array(h.match(/../g)!.map(x => parseInt(x, 16)));

/** لا يُحفظ في القاعدة إلا بصمة رمز الجلسة، فمن يقرأ القاعدة لا يدخل بها */
export const sha = async (s: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
export const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/** مسافة منسوخة مع كلمة المرور أو أرقام عربية لا تجعلها كلمة أخرى */
export const tidyPw = (pw: string) => latin(pw.trim());

export function strong(pw: any, username: string): string {
  if (typeof pw !== 'string') throw new Bad('كلمة المرور يجب أن تكون 10 أحرف على الأقل');
  pw = tidyPw(pw);
  if (pw.length < 10 || pw.length > 128) throw new Bad('كلمة المرور يجب أن تكون 10 أحرف على الأقل');
  if (new Set(pw).size < 5 || pw.toLowerCase().includes(username.toLowerCase()) || !/\d/.test(pw) || !/\p{L}/u.test(pw)) throw new Bad('استخدم كلمة مرور فيها حروف وأرقام، ولا تحتوي على اسم المستخدم');
  return pw;
}
async function derive(pw: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256));
}
export async function hashPw(pw: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ROUNDS}$${hex(salt)}$${hex(await derive(pw, salt, ROUNDS))}`;
}
/** بلا حساب نحسب بصمة أيضًا، حتى لا يكشف زمن الرد أسماء المستخدمين */
export async function checkPw(pw: string, stored?: string): Promise<boolean> {
  const [, rounds, salt, want] = (stored || `pbkdf2$${ROUNDS}$${'00'.repeat(16)}$${'00'.repeat(32)}`).split('$');
  const got = await derive(tidyPw(pw), bytes(salt), +rounds), exp = bytes(want);
  return got.reduce((d, b, i) => d | b ^ exp[i], 0) === 0 && !!stored;
}
