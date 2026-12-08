# طلبي — Flutter

تطبيق Flutter واحد لأندرويد وiOS، يتصل بخادم طلبي الحالي وقاعدة Neon من خلال API فقط.

المتطلبات: Flutter stable وDart 3.4+؛ Android Studio لبناء Android؛ وmacOS مع Xcode لبناء iOS.

من هذا المجلد نفّذ مرة واحدة:

    flutter create --platforms=android,ios --org ps.talabe .
    flutter pub get
    flutter run

عنوان API الافتراضي هو https://talabe.vercel.app/api ويمكن تغييره عبر dart-define باسم TALABE_API_URL.

الموجود حالياً: تسجيل الدخول والتسجيل للأدوار الأساسية، حفظ جلسة cookie، طلبات التوصيل وسجلها، تحكم السائق بالاتصال وتحديث مراحل الطلب، المحفظة، وواجهة عربية RTL.

ملاحظات: لم يكتمل الدفع الحقيقي أو الإشعارات الفورية أو تتبع GPS في الخلفية أو لوحة الشركة الكاملة. صورة رخصة السائق ترسل مؤقتاً كـ data URL لأن API الحالي لا يوفّر خدمة رفع ملفات منفصلة. لا توجد أسرار Neon أو مفاتيح إدارة داخل التطبيق. موقع الويب الحالي سيبقى حتى فصل موقع السياسات والدعم.

قبل اختبار رفع صورة رخصة السائق على iOS، أضف مفتاح NSPhotoLibraryUsageDescription إلى ios/Runner/Info.plist مع وصف عربي واضح لسبب الوصول إلى الصور.

قبل الدمج أو إصدار النسخة الأولى شغّل flutter analyze وflutter test، ثم اختبر تسجيل الدخول والتسجيل وإنشاء الطلب وتحديثه على جهاز Android فعلي ومحاكي iOS. لا يمكن بناء iOS من Linux؛ يلزم macOS وXcode.
