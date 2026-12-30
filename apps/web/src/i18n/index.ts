import { rally } from "./rally";
const copy: Record<string, string> = {
  kn: "ಕನ್ನಡ|ಓಟ ಆರಂಭಿಸಿ|ಇಂದಿನ ಹಂತ|ನಿಮ್ಮ ದಾಖಲೆ|ಫಲಿತಾಂಶ|ಹಿಂದಿನ ಓಟ|ಆನ್‌ಲೈನ್|ಸ್ನೇಹಿತರು|ಗ್ಯಾರೇಜ್|ಕ್ಲಿಪ್‌ಗಳು|ಸೆಟ್ಟಿಂಗ್‌ಗಳು|ಲಾಗಿನ್|ಭಾಷೆ|ಕ್ಯಾಮೆರಾ|ಗ್ರಾಫಿಕ್ಸ್|ಫ್ರೇಮ್ ದರ|ಒಟ್ಟು ಧ್ವನಿ|ಧ್ವನಿ ಪರಿಣಾಮ|ಸಂಗೀತ|ನಿಯಂತ್ರಣಗಳು|ಓರೆ ಮಾಡಿ|ಸೂಕ್ಷ್ಮತೆ|ಸ್ಟೀರಿಂಗ್|ನಿಧಾನ|ತಕ್ಷಣ|ಗುಂಡಿಗಳು|ಗಾತ್ರ|ಆಡುವ ವಿಧಾನ|ಟ್ಯೂನಿಂಗ್|ಮತ್ತೆ ಆರಂಭಿಸಿ|ವಿರಾಮ|ಮುಂದುವರಿಸಿ|ಮುಖ್ಯ ಪುಟ|ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ|ಓಟ ಮುಗಿದಿದೆ|ಸತತ ದಿನಗಳು|ರಾಷ್ಟ್ರಗಳ ಕಪ್|ಅಂಗಡಿ|ಪೆಟ್ಟಿಗೆಗಳು|ಖಾತೆ|ಖಾತೆ ತೆರೆಯಿರಿ|ಇಮೇಲ್|ಗುಪ್ತಪದ|ದೇಶ|ಬಳಕೆದಾರರ ಹೆಸರು|ನೋಂದಣಿ|ಹೊರಬನ್ನಿ|ಮರುಪ್ರಸಾರ|ಆಡಿ|ಮುಚ್ಚಿ|ಘೋಸ್ಟ್ ಜೊತೆ ಓಡಿ|ಗೇಟ್‌ಗಳು|ವೇಗ|ಬ್ರೇಕ್|ಸಂಗೀತ ಪಟ್ಟಿ|ಲಾಗ್ ಔಟ್|ಖಾತೆ ಅಳಿಸಿ|ತ್ವರಿತ ಓಟ|ಓಟ ಆಯೋಜಿಸಿ|ಓಟ ಸೇರಿ|ಅಭ್ಯಾಸದ ಓಟಗಳು|ಮರುಹೊಂದಿಸಿ|ಟ್ಯೂನಿಂಗ್ ಮುಗಿಸಿ|ಹೊಸ ದಾಖಲೆ!|ವಿರಾಮ",
  en: "English|DO A LAP|Daily stage|Personal best|Standings|Archive|Online|Friends|Garage|My clips|Settings|Sign in|Language|Camera|Graphics|Frame rate|Master|Effects|Music|Controls|Tilt|Tilt strength|Steering|Smooth|Instant|Buttons|UI size|How to play|Tuning|Restart|Pause|Resume|Main menu|Retry|Lap complete|Streak|Nations Cup|Shop|Crates|Account|Create account|Email|Password|Country|Username|Register|Exit|Replay|Play|Close|Race ghost|Gates|Gas|Brake|Soundtrack|Sign out|Delete account|Quick match|Host a race|Join race|Unranked test laps|Reset|Exit tuning|Personal best!|Paused",
  zh: "简体中文|跑一圈|每日赛段|个人最佳|排行榜|历史赛道|在线|好友|车库|我的片段|设置|登录|语言|镜头|画质|帧率|主音量|音效|音乐|控制|倾斜|倾斜强度|转向|平滑|即时|按钮|界面大小|玩法|调校|重启|暂停|继续|主菜单|重试|完赛|连续挑战|国家杯|商店|宝箱|账户|创建账户|电子邮件|密码|国家|用户名|注册|退出|回放|播放|关闭|挑战幽灵|检查点|油门|刹车|配乐|退出登录|删除账户|快速匹配|创建比赛|加入比赛|非排位测试|重置|退出调校|个人最佳！|已暂停",
  es: "Español|Dar una vuelta|Etapa diaria|Mejor marca|Clasificación|Archivo|En línea|Amigos|Garaje|Mis clips|Ajustes|Acceder|Idioma|Cámara|Gráficos|Fotogramas|Volumen|Efectos|Música|Controles|Inclinación|Sensibilidad|Dirección|Suave|Instantánea|Botones|Tamaño de interfaz|Cómo jugar|Ajuste|Reiniciar|Pausa|Continuar|Menú principal|Reintentar|Vuelta completa|Racha|Copa de Naciones|Tienda|Cajas|Cuenta|Crear cuenta|Correo|Contraseña|País|Usuario|Registrarse|Salir|Repetición|Reproducir|Cerrar|Correr contra fantasma|Puertas|Acelerar|Frenar|Banda sonora|Salir de cuenta|Eliminar cuenta|Partida rápida|Crear carrera|Unirse|Pruebas sin clasificar|Restablecer|Salir de ajustes|¡Récord personal!|Pausa",
  ar: "العربية|ابدأ جولة|مرحلة اليوم|أفضل زمن|الترتيب|الأرشيف|عبر الشبكة|الأصدقاء|المرآب|مقاطعي|الإعدادات|دخول|اللغة|الكاميرا|الرسومات|معدل الإطارات|الصوت العام|المؤثرات|الموسيقى|التحكم|الإمالة|حساسية الإمالة|التوجيه|سلس|فوري|أزرار|حجم الواجهة|طريقة اللعب|ضبط|إعادة|توقف|متابعة|القائمة الرئيسية|حاول مجددا|اكتملت الجولة|سلسلة الأيام|كأس الأمم|المتجر|الصناديق|الحساب|إنشاء حساب|البريد الإلكتروني|كلمة المرور|البلد|اسم المستخدم|تسجيل|خروج|إعادة العرض|تشغيل|إغلاق|سابق الشبح|البوابات|تسارع|فرامل|المقطوعة|تسجيل الخروج|حذف الحساب|مباراة سريعة|استضافة سباق|انضمام|تجارب غير مصنفة|إعادة ضبط|إنهاء الضبط|أفضل زمن!|متوقف",
  fr: "Français|Faire un tour|Étape du jour|Record personnel|Classement|Archives|En ligne|Amis|Garage|Mes clips|Réglages|Connexion|Langue|Caméra|Graphismes|Fréquence|Volume|Effets|Musique|Commandes|Inclinaison|Sensibilité|Direction|Souple|Directe|Boutons|Taille de l’interface|Comment jouer|Réglage|Relancer|Pause|Reprendre|Menu principal|Réessayer|Tour terminé|Série|Coupe des nations|Boutique|Caisses|Compte|Créer un compte|Courriel|Mot de passe|Pays|Pseudo|Inscription|Quitter|Rediffusion|Lire|Fermer|Défier le fantôme|Portes|Gaz|Frein|Bande sonore|Déconnexion|Supprimer le compte|Partie rapide|Créer une course|Rejoindre|Essais hors classement|Réinitialiser|Quitter les réglages|Record personnel !|Pause",
  pt: "Português|Dar uma volta|Etapa diária|Melhor tempo|Classificação|Arquivo|Online|Amigos|Garagem|Meus clipes|Configurações|Entrar|Idioma|Câmera|Gráficos|Taxa de quadros|Volume geral|Efeitos|Música|Controles|Inclinação|Sensibilidade|Direção|Suave|Instantânea|Botões|Tamanho da interface|Como jogar|Ajustes|Reiniciar|Pausa|Continuar|Menu principal|Tentar de novo|Volta completa|Sequência|Copa das Nações|Loja|Caixas|Conta|Criar conta|E-mail|Senha|País|Usuário|Registrar|Sair|Replay|Reproduzir|Fechar|Correr contra fantasma|Portões|Acelerar|Frear|Trilha sonora|Desconectar|Excluir conta|Partida rápida|Criar corrida|Participar|Teste sem ranking|Redefinir|Sair dos ajustes|Recorde pessoal!|Pausado",
  id: "Bahasa Indonesia|Mulai putaran|Etape harian|Rekor pribadi|Klasemen|Arsip|Daring|Teman|Garasi|Klip saya|Pengaturan|Masuk|Bahasa|Kamera|Grafis|Laju bingkai|Volume utama|Efek|Musik|Kontrol|Kemiringan|Sensitivitas|Kemudi|Halus|Instan|Tombol|Ukuran UI|Cara bermain|Setelan|Mulai ulang|Jeda|Lanjut|Menu utama|Coba lagi|Putaran selesai|Beruntun|Piala Negara|Toko|Peti|Akun|Buat akun|Email|Kata sandi|Negara|Nama pengguna|Daftar|Keluar|Putar ulang|Putar|Tutup|Lawan bayangan|Gerbang|Gas|Rem|Lagu|Keluar akun|Hapus akun|Balapan cepat|Buat balapan|Gabung|Tes tanpa peringkat|Atur ulang|Keluar setelan|Rekor pribadi!|Dijeda",
  ru: "Русский|Начать заезд|Этап дня|Личный рекорд|Рейтинг|Архив|Онлайн|Друзья|Гараж|Мои клипы|Настройки|Войти|Язык|Камера|Графика|Частота кадров|Громкость|Эффекты|Музыка|Управление|Наклон|Чувствительность|Руль|Плавно|Мгновенно|Кнопки|Размер интерфейса|Как играть|Тюнинг|Заново|Пауза|Продолжить|Главное меню|Повторить|Круг завершён|Серия|Кубок наций|Магазин|Ящики|Аккаунт|Регистрация|Почта|Пароль|Страна|Имя игрока|Создать|Выйти|Повтор|Смотреть|Закрыть|Гонка с тенью|Ворота|Газ|Тормоз|Трек|Выйти из аккаунта|Удалить аккаунт|Быстрая гонка|Создать гонку|Войти в гонку|Без рейтинга|Сброс|Выйти из тюнинга|Личный рекорд!|Пауза",
  de: "Deutsch|Runde fahren|Tagesetappe|Bestzeit|Rangliste|Archiv|Online|Freunde|Garage|Meine Clips|Einstellungen|Anmelden|Sprache|Kamera|Grafik|Bildrate|Lautstärke|Effekte|Musik|Steuerung|Neigung|Empfindlichkeit|Lenkung|Sanft|Direkt|Tasten|UI-Größe|Spielanleitung|Tuning|Neustart|Pause|Weiter|Hauptmenü|Erneut|Runde beendet|Serie|Nationenpokal|Shop|Kisten|Konto|Konto erstellen|E-Mail|Passwort|Land|Benutzername|Registrieren|Beenden|Wiederholung|Abspielen|Schließen|Gegen Geist fahren|Tore|Gas|Bremse|Musiktitel|Abmelden|Konto löschen|Schnelles Rennen|Rennen erstellen|Beitreten|Test ohne Wertung|Zurücksetzen|Tuning beenden|Bestzeit!|Pause",
  it: "Italiano|Fai un giro|Tappa del giorno|Record personale|Classifica|Archivio|Online|Amici|Garage|I miei clip|Impostazioni|Accedi|Lingua|Telecamera|Grafica|Fotogrammi|Volume|Effetti|Musica|Comandi|Inclinazione|Sensibilità|Sterzo|Fluido|Immediato|Pulsanti|Dimensione UI|Come giocare|Assetto|Riavvia|Pausa|Riprendi|Menu principale|Riprova|Giro completo|Serie|Coppa delle nazioni|Negozio|Casse|Account|Crea account|Email|Password|Paese|Nome utente|Registrati|Esci|Replay|Riproduci|Chiudi|Sfida fantasma|Porte|Gas|Freno|Colonna sonora|Disconnetti|Elimina account|Partita rapida|Crea gara|Partecipa|Test non classificati|Ripristina|Esci dall’assetto|Record personale!|Pausa",
  ja: "日本語|走り出す|本日のステージ|自己ベスト|順位表|過去のコース|オンライン|フレンド|ガレージ|マイクリップ|設定|ログイン|言語|カメラ|画質|フレームレート|主音量|効果音|音楽|操作|傾き|傾き感度|ステアリング|滑らか|即時|ボタン|画面サイズ|遊び方|調整|再スタート|一時停止|再開|メインメニュー|リトライ|完走|連続記録|国別カップ|ショップ|ボックス|アカウント|アカウント作成|メール|パスワード|国|ユーザー名|登録|終了|リプレイ|再生|閉じる|ゴーストと対戦|ゲート|アクセル|ブレーキ|楽曲|ログアウト|アカウント削除|クイック対戦|レース開催|参加|ランク外テスト|リセット|調整を終了|自己ベスト！|一時停止",
  hi: "हिन्दी|रेस शुरू करें|आज का ट्रैक|सर्वश्रेष्ठ समय|रैंकिंग|संग्रह|ऑनलाइन|दोस्त|गैरेज|मेरी क्लिप|सेटिंग्स|लॉग इन|भाषा|कैमरा|ग्राफ़िक्स|फ़्रेम दर|मुख्य आवाज़|प्रभाव|संगीत|नियंत्रण|झुकाव|संवेदनशीलता|स्टीयरिंग|सहज|तुरंत|बटन|इंटरफ़ेस आकार|कैसे खेलें|ट्यूनिंग|फिर शुरू करें|रोकें|जारी रखें|मुख्य मेन्यू|फिर खेलें|लैप पूरा हुआ|सिलसिला|राष्ट्र कप|दुकान|पेटियाँ|खाता|खाता बनाएँ|ईमेल|पासवर्ड|देश|उपयोगकर्ता नाम|पंजीकरण|बाहर जाएँ|रीप्ले|चलाएँ|बंद करें|घोस्ट को चुनौती दें|गेट|गैस|ब्रेक|संगीत ट्रैक|लॉग आउट|खाता मिटाएँ|त्वरित रेस|रेस बनाएँ|रेस में जुड़ें|बिना रैंक के लैप|रीसेट|ट्यूनिंग बंद करें|सर्वश्रेष्ठ समय!|रुका हुआ",
};
export const languages = Object.keys(copy).map((k) => [
  k,
  copy[k].split("|")[0],
]);
let dictionary = new Map<string, string>();
export function language(code: string) {
  if (!Object.hasOwn(copy, code)) code = "en";
  document.documentElement.lang = code === "zh" ? "zh-CN" : code;
  document.documentElement.dir = code === "ar" ? "rtl" : "ltr";
  const values = (copy[code] + "|" + rally[code]).split("|");
  dictionary = new Map(
    (copy.en + "|" + rally.en).split("|").map((x, i) => [x, values[i]]),
  );
}
const kannadaControls: Record<string, string> = {
  "Bengaluru mood": "ಬೆಂಗಳೂರು ವಾತಾವರಣ",
  "Friday Night": "ಶುಕ್ರವಾರ ರಾತ್ರಿ",
  "Monsoon Dusk": "ಮಳೆಗಾಲದ ಸಂಜೆ",
  "Morning Mist": "ಬೆಳಗಿನ ಮಂಜು",
  Headlights: "ಮುಂದಿನ ದೀಪಗಳು",
  Auto: "ಸ್ವಯಂಚಾಲಿತ",
  On: "ಆನ್",
  Off: "ಆಫ್",
  "Split buttons": "ಎರಡು ಗುಂಡಿಗಳು",
  "Drag slider": "ಎಳೆದು ತಿರುಗಿಸಿ",
  "Touch controls": "ಸ್ಪರ್ಶ ನಿಯಂತ್ರಣಗಳು",
  "Tilt sensitivity": "ಓರೆಯ ಸೂಕ್ಷ್ಮತೆ",
  Calibrate: "ಮಧ್ಯಕ್ಕೆ ಹೊಂದಿಸಿ",
  "Tilt centered": "ಮಧ್ಯಕ್ಕೆ ಹೊಂದಿಸಲಾಗಿದೆ",
  "Tilt requires HTTPS": "ಓರೆ ನಿಯಂತ್ರಣಕ್ಕೆ HTTPS ಅಗತ್ಯ",
  "No sensor data. Tap Tilt to allow access.":
    "ಸೆನ್ಸರ್ ಮಾಹಿತಿ ಇಲ್ಲ. ಅನುಮತಿಗಾಗಿ ಓರೆ ಮಾಡಿ ಒತ್ತಿ.",
  "Orientation unavailable or permission denied":
    "ಸೆನ್ಸರ್ ಲಭ್ಯವಿಲ್ಲ ಅಥವಾ ಅನುಮತಿ ಸಿಗಲಿಲ್ಲ",
  Left: "ಎಡ",
  Right: "ಬಲ",
  "Auto-accelerate": "ಸ್ವಯಂ ವೇಗ",
  "Handbrake button": "ಹ್ಯಾಂಡ್‌ಬ್ರೇಕ್ ಗುಂಡಿ",
  "Haptic vibration": "ಕಂಪನ",
  "Left-handed layout": "ಎಡಗೈ ವಿನ್ಯಾಸ",
  "Button size": "ಗುಂಡಿಯ ಗಾತ್ರ",
  "Button opacity": "ಗುಂಡಿಯ ಅಪಾರದರ್ಶಕತೆ",
  "Rotate for wide view": "ಅಡ್ಡವಾಗಿ ತಿರುಗಿಸಿ",
  Fullscreen: "ಪೂರ್ಣ ತೆರೆ",
  "Fullscreen unavailable": "ಪೂರ್ಣ ತೆರೆ ಲಭ್ಯವಿಲ್ಲ",
  Mobile: "ಮೊಬೈಲ್",
  Download: "ಡೌನ್‌ಲೋಡ್",
  "Share clip": "ಕ್ಲಿಪ್ ಹಂಚಿಕೊಳ್ಳಿ",
  "Add to Home Screen": "ಮುಖಪುಟಕ್ಕೆ ಸೇರಿಸಿ",
  "Use HTTPS. On iPhone open Safari → Share → Add to Home Screen. On Android use Chrome → Menu → Add to Home screen or Install app.":
    "HTTPS ಬಳಸಿ. ಐಫೋನ್‌ನಲ್ಲಿ Safari → Share → Add to Home Screen ಆಯ್ಕೆ ಮಾಡಿ. ಆಂಡ್ರಾಯ್ಡ್‌ನಲ್ಲಿ Chrome → Menu → Add to Home screen ಅಥವಾ Install app ಒತ್ತಿ.",
  "Hold Gas to accelerate. Brake slows the car, then reverses. Hold both pedals or use the optional HB button to slide.":
    "ವೇಗ ಹೆಚ್ಚಿಸಲು ವೇಗ ಗುಂಡಿ ಒತ್ತಿ ಹಿಡಿಯಿರಿ. ಬ್ರೇಕ್ ಹಿಡಿದರೆ ಕಾರು ನಿಧಾನವಾಗಿ ನಿಂತು ಹಿಂದಕ್ಕೆ ಚಲಿಸುತ್ತದೆ. ಜಾರಲು ಎರಡೂ ಪೆಡಲ್‌ಗಳನ್ನು ಒತ್ತಿ ಅಥವಾ HB ಬಳಸಿ.",
  "Slide between arrows to steer, or use Settings to choose Drag slider or Tilt. On HTTPS, tap Tilt to allow access, hold the phone level and tap Calibrate.":
    "ತಿರುಗಲು ಬಾಣಗಳ ನಡುವೆ ಬೆರಳನ್ನು ಸರಿಸಿ. ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಎಳೆಯುವ ಅಥವಾ ಓರೆ ಮಾಡುವ ಆಯ್ಕೆ ಇದೆ. HTTPS ಪುಟದಲ್ಲಿ ಓರೆ ಮಾಡಲು ಅನುಮತಿ ನೀಡಿ, ಫೋನ್ ಸಮವಾಗಿ ಹಿಡಿದು ಮಧ್ಯಕ್ಕೆ ಹೊಂದಿಸಿ ಒತ್ತಿ.",
  "Auto-accelerate drives until you brake. Swap sides with Left-handed layout. Adjust size, opacity and vibration in Settings. Use the top buttons for camera, restart, pause and fullscreen where available.":
    "ಸ್ವಯಂ ವೇಗವು ಬ್ರೇಕ್ ಒತ್ತುವವರೆಗೆ ಕಾರನ್ನು ಓಡಿಸುತ್ತದೆ. ಎಡಗೈ ವಿನ್ಯಾಸದಿಂದ ಬದಿ ಬದಲಿಸಿ. ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಗಾತ್ರ, ಪಾರದರ್ಶಕತೆ ಮತ್ತು ಕಂಪನ ಬದಲಿಸಿ. ಕ್ಯಾಮೆರಾ, ಮರುಪ್ರಾರಂಭ, ವಿರಾಮ ಮತ್ತು ಪೂರ್ಣ ತೆರೆಗೆ ಮೇಲಿನ ಗುಂಡಿಗಳನ್ನು ಬಳಸಿ.",
};
export function t(key: string) {
  return (
    dictionary.get(key) ??
    (document.documentElement.lang === "kn"
      ? kannadaControls[key]
      : undefined) ??
    key
  );
}
