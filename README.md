# دليل | DALIL
منصة لمعالجة الفاقد التعليمي وتنظيم الورشات في مراكز الإيواء. هاكاثون إنصاف — المجموعة C3.

موقع ثابت (HTML / CSS / JavaScript) دون خطوة بناء، وقاعدة البيانات والمصادقة على Supabase.

## 1) Supabase
1. أنشئ مشروعًا على https://supabase.com
2. SQL Editor ← الصق `supabase/schema.sql` كاملًا ← Run (مرة واحدة على مشروع فارغ).
3. للعرض التجريبي فقط: من إعدادات Authentication عطّل **Confirm email**. أعد تفعيلها قبل أي استخدام حقيقي.
4. انسخ **Project URL** ومفتاح **anon / publishable** إلى `js/config.js`.

> لا تضع مفتاح `service_role` أو `secret` في المستودع أبدًا.

## 2) حساب المدير
سجّل حسابًا عاديًا من الموقع (اختر "مقدم خدمة")، ثم نفّذ في SQL Editor:
```sql
update public.profiles set role='admin', status='approved', shelter_id=null
where id=(select id from auth.users where email='you@example.com');
```

## 3) النشر على GitHub Pages
1. أنشئ مستودعًا جديدًا، وارفع **محتويات** هذا المجلد (ليكون `index.html` في الجذر).
2. Settings ← Pages ← Deploy from a branch ← `main` ← `/ (root)` ← Save.
3. الرابط: `https://USERNAME.github.io/REPO/`
4. في Supabase ← Authentication ← URL Configuration ضع هذا الرابط في **Site URL**.

## 4) التجربة بالترتيب
المدير ← يسجل مسؤول مركز ← المدير يعتمده ← يسجل معلم وطالب ← المدير يعتمد المعلم، والمركز يعتمد الطالب ← الطالب يشخّص ← المركز ينشر احتياجًا ويدعو ← المعلم يتقدم ← المركز يقبل.

## حدود النسخة الحالية
- التشخيص يُحسب في المتصفح، فيمكن لمستخدم متمرس تغيير نتيجته.
- لا إشعارات، ولا استعادة كلمة المرور، ولا عمل دون إنترنت.
- قبل استخدامها مع أطفال حقيقيين: مراجعة قانونية، وسياسة خصوصية مكتوبة، ومراجعة أمنية.
