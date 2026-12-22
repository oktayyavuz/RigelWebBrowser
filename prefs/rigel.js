// Rigel varsayılan tercihleri. setup.sh/run.sh bunu Firefox'un browser/defaults/preferences/ klasörüne kopyalar
// (firefox.js'ten SONRA yüklenir; defaults/pref/ olsaydı firefox.js bizim değerleri ezerdi):
// bunlar *varsayılan* değerlerdir, kullanıcının ayarlardan yaptığı değişiklikler kalıcı olur.
// (user.js kullanılmaz; o her açılışta kullanıcının seçimlerini ezerdi.)

// Geliştirici araçları (F12) sağda açılır, altta değil.
// Uzak hata ayıklama (devtools.debugger.remote-enabled / prompt-connection) üretim profilinde kapalı kalır;
// geliştirme ortamı için proto/setup.sh profiline yazılır.
pref("devtools.toolbox.host", "right");

// İlk açılış gürültüsü
pref("userChromeJS.firstRunShown", true); // fx-autoconfig'in "… is being modified" şeridi
pref("browser.shell.checkDefaultBrowser", false);
pref("browser.aboutwelcome.enabled", false);
pref("browser.startup.homepage_override.mstone", "ignore");
pref("trailhead.firstrun.didSeeAboutWelcome", true);
pref("app.update.auto", false);

// Telemetri yok
pref("datareporting.policy.dataSubmissionEnabled", false);
pref("datareporting.healthreport.uploadEnabled", false);
pref("toolkit.telemetry.enabled", false);
pref("toolkit.telemetry.unified", false);
pref("toolkit.telemetry.reportingpolicy.firstRun", false);
pref("app.shield.optoutstudies.enabled", false);
pref("browser.newtabpage.activity-stream.feeds.telemetry", false);
pref("browser.newtabpage.activity-stream.telemetry", false);
pref("browser.ping-centre.telemetry", false);
// Glean (FOG) yüklemeleri datareporting.healthreport.uploadEnabled ile kapanır; ek olarak her ping türü ve sunucu da kapalı
pref("datareporting.usage.uploadEnabled", false);
pref("toolkit.telemetry.server", "");
pref("toolkit.telemetry.archive.enabled", false);
pref("toolkit.telemetry.newProfilePing.enabled", false);
pref("toolkit.telemetry.updatePing.enabled", false);
pref("toolkit.telemetry.shutdownPingSender.enabled", false);
pref("toolkit.telemetry.firstShutdownPing.enabled", false);
pref("toolkit.telemetry.bhrPing.enabled", false);
pref("toolkit.telemetry.coverage.opt-out", true);
pref("toolkit.coverage.opt-out", true);
pref("toolkit.coverage.endpoint.base", "");
pref("app.normandy.enabled", false);
pref("app.normandy.api_url", "");
pref("browser.crashReports.unsubmittedCheck.autoSubmit2", false);
pref("browser.newtabpage.activity-stream.telemetry.structuredIngestion.endpoint", "");

// Veri tasarrufu: tahmini bağlantılar ve ön yüklemeler kapalı (Ayarlar › Sistem › Veri tasarrufu açıp kapatır).
// Sayfa açılışını çok az yavaşlatır, kotalı/kopan bağlantıda gereksiz trafiği keser.
pref("network.prefetch-next", false);
pref("network.dns.disablePrefetch", true);
pref("network.dns.disablePrefetchFromHTTPS", true);
pref("network.predictor.enabled", false);
pref("network.predictor.enable-prefetch", false);
pref("network.http.speculative-parallel-limit", 0);
pref("browser.urlbar.speculativeConnect.enabled", false);
pref("browser.places.speculativeConnect.enabled", false);

// Bildirim gizliliği (notifications.sys.mjs): içeriği gizle / yalnız sitenin sekmesi açıkken göster; site başına değerler JSON
pref("rigel.notifications.hideContent", false);
pref("rigel.notifications.onlyWithTab", false);
pref("rigel.notifications.merge", true);
pref("rigel.notifications.sites", "{}");
pref("rigel.notifications.quiet", false);

// Web uygulamaları: Firefox'un yerleşik "Taskbar Tabs" özelliği (Uygulama olarak kur; webapps/api.mjs)
pref("browser.taskbarTabs.enabled", true);

// Animasyonları azalt: auto (sistemi izle) | on | off
pref("rigel.reduceMotion", "auto");
// Bulanıklık ve cam efektlerini kapat (WebRender yükünü düşürür)
pref("rigel.reduceBlur", false);

// Gizlilik
pref("privacy.globalprivacycontrol.enabled", true);
pref("dom.security.https_only_mode", true);
pref("privacy.query_stripping.enabled", true);
pref("privacy.query_stripping.enabled.pbmode", true);
pref("browser.contentblocking.category", "strict");

// Başlangıç: önceki oturumu geri yükle (alanlar/workspace'ler bunu kullanır)
pref("browser.startup.page", 3);
// "Yeni sekme aç" seçilse bile son oturum saklı kalır: açılışta "Önceki oturumu geri yükle" şeridi ve paletteki komut (zen/session.mjs).
// Çökme sonrası da kurtarma açık kalır.
pref("browser.sessionstore.resume_from_crash", true);
pref("browser.sessionstore.interval", 15000);

// Sekmeler
pref("browser.tabs.unloadOnLowMemory", true);

// Bellek (memory/unload.mjs, memory/saver.mjs, Ayarlar › Bellek)
// Kullanılmayan sekmeleri uyutma: bu kadar dakika açılmayan arka plan sekmesinin belleği boşaltılır (0 = kapalı).
// Seçili, sabit, sesli, resim içinde resim, formu doldurulmuş sekmeler ve web uygulamaları hiçbir zaman uyutulmaz.
pref("rigel.memory.autoUnloadMinutes", 30);
// "Asla uyutma" alan adları (JSON dizisi)
pref("rigel.memory.neverSites", "[]");
// Bellek tasarrufu profili anahtarı; açılınca saver.mjs'teki tercihleri kullanıcı değeri olarak yazar (kapanınca siler).
// Ölçüm (20 ayrı alan adı, 3 sayfa gezinmeli, 2 dakika sonra, aynı iş yükü): varsayılan ortalama ~1010 MB / 22 süreç,
// profil açıkken ~720 MB / 10 süreç; ölçümler arası sapma yaklaşık %20 (ana makine takas kullanıyordu).
// Varsayılan olarak kapalı: bilinmeyen siteler ortak süreçleri paylaşır, yani siteler arası süreç yalıtımının bir kısmından
// vazgeçilir (giriş yapılan, izin verilen, COOP kullanan siteler yine ayrı süreçte kalır).
// Geri/ileri önbelleğini 4 sayfaya ve 10 dakikaya indirmek ile kapalı sekme geçmişini kısmak tek başına ölçülebilir kazanç
// vermedi; bu yüzden varsayılana alınmadı (profilde yalnız geri/ileri önbelleği 1'e iner).
// Bellek tasarrufu kademesi (memory/saver.mjs): off (Standart) | balanced (Dengeli) | aggressive (Agresif).
// Eski boolean tercih rigel.memory.saver uyumluluk için korunur.
pref("rigel.memory.mode", "off");
pref("rigel.memory.saver", false);

// Medya: VA-API donanım çözme
pref("media.ffmpeg.vaapi.enabled", true);

// Yan Panel düzeni: Firefox'un yerel dikey sekmeleri (Rigel bunları yeniden biçimler)
pref("sidebar.expandOnHover", false);
pref("sidebar.position_start", true);
pref("sidebar.animation.enabled", false);
pref("sidebar.verticalTabs.dragToPinPromo.dismissed", true);
pref("sidebar.new-sidebar.has-used", true);
pref("browser.toolbars.bookmarks.visibility", "newtab");
// Alt tuşu tek başına Firefox menü çubuğunu (Dosya Düzen Görünüm…) açmasın; çubuk ayrıca CSS'te gizli (theme/motion.css)
pref("ui.key.menuAccessKeyFocuses", false);
// Çerçevesiz pencere: sistem başlık çubuğu yok, pencere düğmelerini Rigel çizer
pref("browser.tabs.inTitlebar", 1);
pref("browser.tabs.hoverPreview.enabled", false);

// ---- Marka ve dağıtım (C) ----
// Yeni sekme ve ana sayfa: Rigel sayfası (branding.sys.mjs AboutNewTab'ı da buna yönlendirir)
pref("browser.startup.homepage", "chrome://rigel/content/newtab/newtab.html");
pref("browser.newtabpage.activity-stream.showSponsored", false);
pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
pref("browser.newtabpage.activity-stream.feeds.topsites", false);
pref("browser.topsites.contile.enabled", false);

// Kullanım koşulları / veri politikası bildirimi: dağıtım için "gösterme" anahtarı.
// Kullanıcı adına hiçbir şey kabul edilmez (SkipTermsOfUse ilkesi termsofuse.acceptedVersion yazdığı için kullanılmıyor).
pref("termsofuse.bypassNotification", true);
pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);

// Firefox'a özgü arayüz ve tanıtımlar
pref("browser.preferences.moreFromMozilla", false);
pref("browser.preferences.experimental.hidden", true);
pref("browser.vpn_promo.enabled", false);
pref("browser.promo.focus.enabled", false);
pref("browser.promo.pin.enabled", false);
pref("browser.promo.relay.enabled", false);
pref("browser.privatebrowsing.vpnpromourl", "");
pref("browser.contentblocking.report.monitor.enabled", false);
pref("browser.contentblocking.report.vpn.enabled", false);
pref("signon.firefoxRelay.feature", "disabled");
pref("identity.fxaccounts.toolbar.enabled", false);
pref("ui.new-webcompat-reporter.enabled", false);
pref("browser.messaging-system.whatsNewPanel.enabled", false);
pref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.addons", false);
pref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.features", false);
pref("extensions.htmlaboutaddons.recommendations.enabled", false);
pref("extensions.getAddons.showPane", false);
pref("browser.discovery.enabled", false);
pref("browser.shopping.experience2023.enabled", false);
pref("browser.firefox-view.feature-tour", "{\"screen\":\"\",\"complete\":true}");
pref("browser.defaultbrowser.notificationbar", false);
pref("browser.shell.didSkipDefaultBrowserCheckOnFirstRun", true);
pref("browser.startup.upgradeDialog.enabled", false);

// Adres çubuğu: "Firefox Önerileri" grup başlığı ve sponsorlu öneriler yok
pref("browser.urlbar.groupLabels.enabled", false);
pref("browser.urlbar.quicksuggest.enabled", false);
pref("browser.urlbar.suggest.quicksuggest.sponsored", false);
pref("browser.urlbar.suggest.quicksuggest.nonsponsored", false);
pref("browser.urlbar.suggest.pocket", false);
pref("browser.urlbar.suggest.trending", false);
pref("browser.urlbar.suggest.yelp", false);
pref("browser.urlbar.suggest.mdn", false);
pref("browser.urlbar.suggest.addons", false);

// Yerleşik resim içinde resim (PiP): videodan sekme değiştirince otomatik açılır
pref("media.videocontrols.picture-in-picture.enabled", true);
pref("media.videocontrols.picture-in-picture.video-toggle.enabled", true);
pref("media.videocontrols.picture-in-picture.keyboard-controls.enabled", true);
pref("media.videocontrols.picture-in-picture.urlbar-button.enabled", true);
pref("media.videocontrols.picture-in-picture.audio-toggle.enabled", true);
pref("media.videocontrols.picture-in-picture.playback-speed.enabled", true);
pref("media.videocontrols.picture-in-picture.display-text-tracks.enabled", true);
pref("media.videocontrols.picture-in-picture.enable-when-switching-tabs.enabled", true);

// Sekme grupları (K2): etiketler ve "sekme seçince diğer grupları daralt"
pref("rigel.groups.showLabels", true);
pref("rigel.groups.collapseOnSwitch", false);
// Arayüz: alan seçici (auto|icon|full|hidden) ve sade adres görünümü
pref("rigel.spaces.switcher", "auto");
pref("rigel.urlbar.simple", true);
// Çalışma kipleri (modes/): şeritteki gösterge auto (Günlük'te gizli) | always | hidden
pref("rigel.modes.chip", "auto");
// Bölünmüş görünüm: soldaki sayfanın payı (33 | 50 | 67) ve kayıtlı ikililer
pref("rigel.split.ratio", 50);
pref("rigel.split.pairs", "[]");
// Ctrl+Tab: recent | order | off (Firefox'un kendi geçişi). Not panelinin genişliği (280–560)
pref("rigel.switcher", "recent");
pref("rigel.notes.width", 340);
// Görünüm stüdyosu: {} = varsayılan görünüm.
pref("rigel.look", "{}");
pref("rigel.look.packs", "[]");
pref("rigel.look.undo", "");
// Araç düğmeleri ({ orig, hideMenu }), paketlerin açtığı modlar, otomatik gece/gündüz paketi
pref("rigel.look.buttons", "{}");
pref("rigel.look.packMods", "[]");
pref("rigel.look.auto", "{}");
pref("rigel.look.state.auto", "");
