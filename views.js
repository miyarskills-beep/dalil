import { SUBJECTS, LEVELS, DAYS, AR, esc, tag, card, empty, btn, field, form } from './ui.js';
export const SKILLS = ['الجمع', 'الطرح', 'الضرب', 'القسمة'];
export const LESSONS = ['الجمع ضمّ للمجموعات: ابدأ من العدد الأكبر وعُدّ.', 'الطرح أخذ من المجموعة: 23 − 9 = اطرح 10 ثم أعد 1.', 'الضرب جمع متكرر: 6 × 4 هي 6 مجموعات في كل منها 4.', 'القسمة توزيع بالتساوي: 24 ÷ 6 = 4 لكل واحد.'];
const CATS = ['تعليمية', 'توعوية', 'قانونية', 'ترفيهية'], AGES = ['6–9 سنوات', '10–12 سنة', '13–17 سنة', 'شباب', 'أولياء أمور'];

export function match(need, p, area) {
  const r = [['التخصص', 40]];
  if (p.level === need.level) r.push(['المرحلة', 20]);
  if (p.days === need.days) r.push(['الوقت', 20]);
  if (need.mode === 'حضوري') r.push(['الحضور', 10]);
  if (p.area === area) r.push(['المنطقة', 10]);
  return { score: r.reduce((a, x) => a + x[1], 0), why: r.map(x => x.join(' ')).join(' · ') };
}

const needCard = (n, extra = '') => card(`<h3>معلم ${esc(n.subject)} — ${esc(n.shelters?.name)}</h3>${tag(n.status)}
  <span class="mut">${esc(n.level)} · ${esc(n.days)} · ${esc(n.mode)} · ${esc(n.pay)} · ${n.seats} طلاب</span><br>${extra}`);

async function workshops({ q, me }) {
  const list = await q(t => t.from('workshops').select('*').order('created_at', { ascending: false }));
  const stats = await q(t => t.rpc('workshop_stats'));
  const regs = await q(t => t.from('registrations').select('*, profiles(full_name)'));
  const votes = await q(t => t.from('votes').select('*').eq('user_id', me.id));
  const qs = me.role === 'manager' ? await q(t => t.from('questions').select('*')) : [];
  return list.map(w => {
    const s = stats.find(x => x.workshop_id === w.id) || { seats_taken: 0, votes: [], rating: null };
    const r = regs.filter(x => x.workshop_id === w.id), mine = r.some(x => x.student_id === me.id);
    let h = `<h3>${esc(w.title)}</h3>${tag(w.category)} ${tag(w.age_group)} <span class="mut">${s.seats_taken}/${w.capacity}</span>
      <p>${esc(w.goal)}<br><b>${w.fixed_time ? 'الموعد: ' + esc(w.fixed_time) : 'التصويت على الموعد مفتوح'}</b></p>`;
    if (!w.fixed_time) h += w.times.map((t, i) => btn(`${me.role === 'manager' ? 'تثبيت ' : ''}${esc(t)} (${s.votes[i] || 0})`, me.role === 'manager' ? 'fix' : 'vote', `${w.id}:${i}`,
      votes.some(v => v.workshop_id === w.id && v.choice === i) ? '' : 's')).join('');
    if (me.role === 'student') {
      h += mine ? `<p>${tag('✓ مسجل')}</p>` + [1, 2, 3, 4, 5].map(n => btn(n + ' ★', 'rate', `${w.id}:${n}`, 's')).join('')
        : `<label><input type="checkbox" id="ok${w.id}"> ولي أمري موافق</label>${btn('سجّلني', 'join', w.id)}`;
      h += `<input id="q${w.id}" placeholder="سؤال دون اسم" maxlength="300">${btn('إرسال السؤال', 'ask', w.id, 's')}`;
    } else {
      h += `<p class="mut">المسجلون: ${r.map(x => esc(x.profiles?.full_name || x.guest_name)).join('، ') || 'لا أحد'}<br>
        التقييم: ${s.rating ?? '—'} · الأسئلة: ${qs.filter(x => x.workshop_id === w.id).map(x => esc(x.body)).join(' | ') || '—'}</p>
        <input id="g${w.id}" placeholder="اسم مشارك دون حساب" maxlength="80"><label><input type="checkbox" id="ok${w.id}"> موافقة ولي الأمر</label>${btn('تسجيله نيابةً', 'proxy', w.id, 's')}`;
    }
    return card(h);
  }).join('') || empty('لا توجد ورشات بعد.');
}

export const VIEWS = {
  admin: {
    'الحسابات': async ({ q }) => (await q(t => t.from('profiles').select('*, shelters(name)').neq('role', 'admin').order('created_at', { ascending: false }))).map(u =>
      card(`<b>${esc(u.full_name)}</b> ${tag(u.role)} ${tag(u.status)}<p class="mut">${esc([u.shelters?.name, u.subject, u.level, u.area].filter(Boolean).join(' · '))}</p>
      ${u.status !== 'approved' ? btn('اعتماد', 'status', u.id + ':approved') : btn('إيقاف', 'status', u.id + ':suspended', 'd')}
      ${u.status === 'pending' ? btn('رفض', 'status', u.id + ':rejected', 's') : ''}`)).join('') || empty('لا حسابات بعد.'),
    'البلاغات': async ({ q }) => (await q(t => t.from('reports').select('*, profiles(full_name)').order('id', { ascending: false }))).map(r =>
      card(`${esc(r.body)} <span class="mut">— ${esc(r.profiles?.full_name)}</span> ${r.resolved ? tag('عولج') : btn('تمت المعالجة', 'resolve', r.id)}`)).join('') || empty('لا بلاغات.'),
    'السجل': async ({ q }) => (await q(t => t.from('audit_logs').select('*').order('id', { ascending: false }).limit(50))).map(l =>
      card(`${esc(l.action)}<br><span class="mut">${new Date(l.created_at).toLocaleString('ar-EG')}</span>`)).join('') || empty('السجل فارغ.'),
  },
  manager: {
    'الاحتياجات': async ({ q, me }) => {
      const needs = await q(t => t.from('needs').select('*, shelters(name, area)').order('id', { ascending: false }));
      const apps = await q(t => t.from('applications').select('*, profiles(full_name)'));
      const providers = await q(t => t.from('profiles').select('*').eq('role', 'provider').eq('status', 'approved'));
      return form('need', 'احتياج معلم جديد', field('subject', 'المادة', { options: SUBJECTS }) + field('level', 'المرحلة', { options: LEVELS }) + field('days', 'الأيام', { options: DAYS }) +
        field('mode', 'النمط', { options: ['حضوري', 'عن بُعد', 'هجين'] }) + field('pay', 'الطبيعة', { options: ['تطوعي', 'مدفوع'] }) + field('seats', 'عدد الطلاب', { type: 'number', extra: 'min="1" max="200"' }), 'نشر') +
        needs.map(n => {
          const mine = apps.filter(a => a.need_id === n.id);
          let h = mine.map(a => `<p><b>${esc(a.profiles?.full_name)}</b> ${tag(a.status)} ${a.status === 'applied' ? btn('قبول', 'decide', a.id + ':1') + btn('رفض', 'decide', a.id + ':0', 's') : ''}</p>`).join('');
          if (n.status === 'open') h += '<b>الترشيحات</b>' + (providers.filter(p => p.subject === n.subject).map(p => ({ p, ...match(n, p, n.shelters?.area) })).sort((a, b) => b.score - a.score)
            .map(m => `<p>${esc(m.p.full_name)} — ${m.score}/100<br><span class="mut">${esc(m.why)}</span> ${mine.some(a => a.provider_id === m.p.id) ? '' : btn('دعوة', 'invite', n.id + ':' + m.p.id, 's')}</p>`).join('') || '<p class="mut">لا يوجد معتمد بهذا التخصص.</p>');
          if (n.status === 'active') h += btn('تأكيد التلبية', 'close', n.id + ':1');
          if (n.status === 'open' || n.status === 'active') h += btn('إلغاء الاحتياج', 'close', n.id + ':0', 's');
          return needCard(n, h);
        }).join('');
    },
    'الورشات': async ctx => form('workshop', 'ورشة جديدة', field('title', 'العنوان') + field('category', 'النوع', { options: CATS }) + field('age_group', 'الفئة', { options: AGES }) + field('goal', 'الهدف') +
      field('capacity', 'العدد (حتى 20)', { type: 'number', extra: 'min="1" max="20"' }) + field('t1', 'موعد مقترح أول') + field('t2', 'موعد مقترح ثانٍ'), 'إضافة') + await workshops(ctx),
    'الطلاب': async ({ q }) => {
      const list = await q(t => t.from('profiles').select('*').eq('role', 'student'));
      const prog = await q(t => t.from('progress').select('*'));
      return list.map(u => { const p = prog.find(x => x.student_id === u.id); return card(`<b>${esc(u.full_name)}</b> ${tag(u.status)}<br>
        <span class="mut">${p ? (p.level < 4 ? 'يعمل على ' + SKILLS[p.level] : 'أتم المسار') + ' · قبلي ' + p.pre_score + '/8' : 'لم يُشخَّص'}</span><br>
        ${u.status !== 'approved' ? btn('اعتماد', 'status', u.id + ':approved') : btn('إيقاف', 'status', u.id + ':suspended', 'd')}`); }).join('') || empty('لا طلاب مسجلين.');
    },
    'الدعم': async ({ q }) => {
      const programs = await q(t => t.from('programs').select('*, profiles(full_name)'));
      const reqs = await q(t => t.from('support_requests').select('*'));
      return programs.map(p => { const r = reqs.find(x => x.program_id === p.id); return card(`<b>${esc(p.title)}</b> — ${esc(p.profiles?.full_name)}<p>${esc(p.description)}</p>${r ? tag(r.status) : btn('طلب للمركز', 'want', p.id)}`); }).join('') || empty('لا برامج بعد.');
    },
  },
  student: {
    'مساري': async ({ q, me, quiz }) => {
      if (quiz) { const x = quiz.list[quiz.i]; return card(`<p class="mut">سؤال ${quiz.i + 1} من ${quiz.list.length}</p><h2 dir="ltr">${x.text}</h2>${x.options.map(o => btn(o, 'answer', o, 's')).join('')}<br>${btn('لا أعرف', 'answer', 'x', 's')}`); }
      const p = (await q(t => t.from('progress').select('*').eq('student_id', me.id)))[0];
      if (!p) return card(`<h3>لنعرف من أين نبدأ</h3><p>8 أسئلة قصيرة في الرياضيات، دون علامات معلنة أو ترتيب.</p>${btn('ابدأ التشخيص', 'diagnose')}`);
      return SKILLS.map((s, i) => card(`<b>${i + 1}. ${s}</b> ${tag(i < p.level ? '✓ متقنة' : i === p.level ? 'مهارتك الآن' : 'لاحقًا')}${i === p.level ? `<p>${LESSONS[i]}</p>${btn('اختبر نفسك', 'practice', i)}` : ''}`)).join('') + (p.level > 3 ? card('<h3>أحسنت! أتممت المسار.</h3>') : '');
    },
    'الورشات': workshops,
    'توعية': async () => card('<h3>سلامتك أولًا</h3><p>لا تلمس أي جسم غريب. ابتعد وأخبر شخصًا بالغًا.</p><p>لا تشارك اسمك أو مكانك مع غرباء على الإنترنت.</p>'),
  },
  provider: {
    'الاحتياجات': async ({ q, me }) => {
      const needs = await q(t => t.from('needs').select('*, shelters(name)').order('id', { ascending: false }));
      const apps = await q(t => t.from('applications').select('*'));
      return needs.map(n => { const a = apps.find(x => x.need_id === n.id && x.provider_id === me.id); if (!a && n.status !== 'open') return '';
        return needCard(n, (a ? tag(a.status) : '') + (n.status === 'open' && (!a || a.status === 'invited') ? btn('تقدّم', 'apply', n.id) : '')); }).join('') || empty('لا احتياجات مناسبة الآن.');
    },
  },
  institution: {
    'برامجي': async ({ q, me }) => form('program', 'برنامج جديد', field('title', 'اسم البرنامج') + field('description', 'الوصف'), 'نشر') +
      (await q(t => t.from('programs').select('*').eq('institution_id', me.id))).map(p => card(`<b>${esc(p.title)}</b><p>${esc(p.description)}</p>`)).join(''),
    'الطلبات': async ({ q, me }) => (await q(t => t.from('support_requests').select('*, programs!inner(title, institution_id), shelters(name)').eq('programs.institution_id', me.id))).map(r =>
      card(`${esc(r.shelters?.name)} — ${esc(r.programs.title)} ${tag(r.status)} ${r.status === 'pending' ? btn('موافقة', 'support', r.id + ':1') + btn('اعتذار', 'support', r.id + ':0', 's') : ''}`)).join('') || empty('لا طلبات.'),
  },
};
