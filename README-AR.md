# سند (SANAD) — تطبيق Android المحلي المشفّر

هذا المشروع مُهيّأ بالفعل كـ **تطبيق Android مستقل عبر Capacitor** باسم الحزمة **`com.sanad.app`**، يعمل محلياً بالكامل دون خادم خارجي، ويحفظ جميع البيانات المالية داخل IndexedDB بصورة مشفّرة (AES-GCM + PBKDF2 + SHA-256).

## هوية التطبيق
- الاسم بالعربية: **سند**
- الاسم بالإنجليزية (للأجهزة الإنجليزية): **SANAD**
- اسم الحزمة (Package ID): **`com.sanad.app`**
- الإصدار الحالي: `1.0.0` (`versionCode: 1`)
- الصلاحيات: بدون صلاحية `INTERNET` (تطبيق أوفلاين بالكامل)، ومع `POST_NOTIFICATIONS` فقط للتذكيرات.
- النسخ السحابي التلقائي معطّل (`allowBackup="false"`) لحماية مفاتيح الخزنة، مع الاحتفاظ بالبيانات المحلية عند إغلاق التطبيق أو إعادة تشغيل الهاتف أو تحديثه بنفس مفتاح التوقيع.

## أوامر البناء السريعة
```bash
# 1. تثبيت الاعتمادات
npm install

# 2. فحص الصياغة والأوفلاين والاختبارات (21 اختباراً)
npm run check:all

# 3. تصدير ملفات الويب الثابتة ومزامنتها داخل مشروع Android
npm run android:export

# 4. فتح المشروع داخل Android Studio
npm run android:open

# 5. بناء ملف APK تجريبي (Debug) جاهز للتثبيت المباشر
npm run android:build:debug
# المسار: android/app/build/outputs/apk/debug/app-debug.apk

# 6. بناء ملف APK إصدار (Release)
npm run android:build:release
# المسار: android/app/build/outputs/apk/release/

# 7. بناء حزمة Google Play بصيغة AAB
npm run android:bundle:release
# المسار: android/app/build/outputs/bundle/release/app-release.aab
```
> على نظام Windows استخدم الأوامر المنتهية بـ `:windows` مثل `npm run android:build:debug:windows` و`npm run android:bundle:release:windows`.

## التوقيع الآمن لنسخة Release (بدون وضع كلمات مرور في الكود)
يمكن تمرير بيانات مفتاح التوقيع (Keystore) عبر متغيرات البيئة فقط:
- `ANDROID_KEYSTORE_PATH`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

أو استخدام **Build → Generate Signed Bundle / APK** داخل Android Studio.

## البناء التلقائي عبر GitHub Actions
يحتوي المشروع على سير عمل جاهز في `.github/workflows/build-android-apk.yml` يقوم عند رفع التعديلات إلى فرع `main` (أو تشغيله يدوياً من تبويب **Actions**) ببناء ورفع:
1. `sanad-android-debug-apk` (`app-debug.apk`)
2. `sanad-android-release-apk`
3. `sanad-android-release-aab` (`app-release.aab`)

## تحديث التطبيق مستقبلًا دون فقدان البيانات
1. أبقِ اسم الحزمة `com.sanad.app` ومفتاح التوقيع كما هما دائماً.
2. ارفع `versionCode` (مثلاً `2`) وحدّث `versionName` في `android/app/build/gradle`.
3. شغّل `npm run android:export` ثم ابنِ النسخة الجديدة وثبّتها فوق القديمة دون حذف التطبيق.

## تنبيه مهم حول بيئة البناء الحالية
تم فحص وتحديث كافة ملفات Android وCapacitor والاختبارات ومزامنة مجلد `out/` داخل `android/app/src/main/assets/public/` بنجاح، لكن بيئة التعديل السحابية الحالية لا تحتوي على **JDK** أو **Android SDK**، لذلك يتم توليد ملفَي `.apk` و`.aab` النهائيَّين عند تشغيل البناء عبر **GitHub Actions** أو **Android Studio** على جهازك.
