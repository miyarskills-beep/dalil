export const SUBJECTS = ['رياضيات', 'لغة عربية', 'لغة إنجليزية', 'علوم'];
export const LEVELS = ['ابتدائي', 'إعدادي'];
export const DAYS = ['السبت والاثنين', 'الأحد والثلاثاء', 'الأربعاء والخميس'];
export const AREAS = ['شمال غزة', 'غزة', 'الوسطى', 'خان يونس', 'رفح'];
export const AR = { pending:'بانتظار المراجعة', approved:'معتمد', rejected:'مرفوض', suspended:'موقوف', open:'منشور', active:'قيد التنفيذ',
  fulfilled:'تمت التلبية', cancelled:'ملغى', invited:'دعوة', applied:'مقدَّم', accepted:'مقبول', closed:'مغلق',
  admin:'مدير المنصة', manager:'إدارة المركز', student:'طالب', provider:'مقدم خدمة', institution:'مؤسسة داعمة' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const tag = t => `<span class="tag">${esc(AR[t] || t)}</span>`;
export const card = h => `<div class="c">${h}</div>`;
export const empty = t => card(`<span class="mut">${t}</span>`);
export const btn = (label, act, id = '', cls = '') => `<button type="button" class="${cls}" data-a="${act}" data-id="${esc(id)}">${label}</button>`;
export const field = (name, label, { type = 'text', options, required = true, extra = '' } = {}) => `<label>${label}${options
  ? `<select name="${name}">${options.map(o => Array.isArray(o) ? `<option value="${esc(o[0])}">${esc(o[1])}</option>` : `<option>${esc(o)}</option>`).join('')}</select>`
  : `<input name="${name}" type="${type}" ${required ? 'required' : ''} maxlength="140" ${extra}>`}</label>`;
export const form = (id, title, body, label) => `<form class="c" data-f="${id}"><h3>${title}</h3>${body}<button>${label}</button></form>`;
export function say(text) { const m = document.getElementById('msg'); m.textContent = text; clearTimeout(say.t); say.t = setTimeout(() => m.textContent = '', 4000); }
