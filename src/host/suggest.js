'use strict';
// Suggestions from new email (0.9.10): does an email ask for a reminder? Rules only: a date ahead, and next to it a time or
// words such as "please send … by", "amount due", "expires", "appointment". Nothing is saved from it: the person adds, edits
// or ignores each suggestion. Plain functions, no Thunderbird or Node APIs: test/suggest.test.js.
//
// suggestionOf(mail, { now, locale, alarm }) → { kind, summary, date, time, location, quote, alarms, untilDone } | null
//   mail    { subject, body, date (ms) }; alarm: the usual alarm for a reminder at a time, in minutes (null: an hour)
//   kind    'pay' · 'deadline' · 'renew' · 'meet'
//   quote   the words of the email it is taken from, shown on the card. Whatever reads emails in place of these rules
//           (a language model, say) has to give the same: the date is always worked out here, from words that are there.
// isBulk(headers), isAuto(headers): newsletters and mailing lists; automatic answers (headers as messages.getFull gives them)
// isAnswer(waiting, message): is this the answer that a "Remind me if nobody replies" waits for?
const { datesAhead, ownText, findLocation, bareSubject, PREFIX } = require('./maildate');

// ---------------------------------------------------------------- words
// For every language of the app, as beginnings of words ("*…": also inside a word, as in "Stromrechnung"):
//   pay, renew, meet, ask (something is asked of you) · by: "by", "before" just before the date; till: the same after it
const WORDS = {
  en: { pay: 'invoice|your bill|the bill|this bill|bill for|bill is|power bill|phone bill|water bill|credit card bill|amount due|payment|balance due|pay by|please pay|premium|tuition|rent', renew: 'expire|expiring|expiry|expiration|renew|valid until|valid through', meet: 'appointment|meeting|meet|interview|lunch|dinner|breakfast|coffee|call with|video call|phone call|visit|see you|scheduled|booked|reservation|rehearsal|class |classes|workshop|webinar|party|join us|invite you|invited|check-up|checkup|exam|delivery|pick up|pickup|arrives|arrive', ask: 'please|kindly|need|must|submit|send|return|reply|respond|confirm|sign|complete|register|sign up|rsvp|let me know|let us know|deadline|due|could you|can you|would you', by: 'by|before|until|till|due|due on|due date|deadline|no later than|latest|closes|closing' },
  de: { pay: '*rechnung|zahl|*zahlung|*überweis|betrag|fällig|*beitrag|miete', renew: 'läuft ab|abläuft|ablauf|verläng|erneuer|gültig bis', meet: '*termin|treffen|*besprechung|gespräch|mittagessen|abendessen|besuch|einlad|eingeladen|vorstellungsgespräch|*prüfung|*kurs|lieferung|abhol|sehen uns', ask: 'bitte|müss|brauch|send|schick|einreich|antwort|bestätig|unterschr|ausfüll|anmeld|*frist|spätestens|könn|zurück', by: 'bis|bis zum|bis spätestens|vor|vor dem|spätestens|spätestens am|spätestens bis|fällig|fällig am|frist|einsendeschluss' },
  fr: { pay: 'facture|paiement|payer|régler|montant|échéance|loyer|cotisation', renew: 'expir|renouvel|valable jusqu|valide jusqu', meet: 'rendez-vous|rdv|réunion|entretien|déjeuner|dîner|visite|invit|cours|atelier|examen|livraison|réservation|se voir|se retrouve', ask: 'merci de|veuillez|svp|s\'il vous|s\'il te|besoin|devez|dois|envoy|renvoy|répon|confirm|sign|complét|rempli|inscri|limite|pouvez|peux-tu|pourriez', by: 'avant|avant le|d\'ici|d\'ici le|d\'ici au|jusqu\'au|au plus tard|au plus tard le|échéance|limite|date limite|pour le' },
  es: { pay: 'factura|pago|pagar|importe|abonar|vencimiento|cuota|alquiler', renew: 'caduc|vence|renov|válido hasta|válida hasta', meet: 'cita|reunión|entrevista|almuerzo|comida|cena|visita|invit|clase|taller|examen|entrega|reserva|nos vemos', ask: 'por favor|favor de|necesit|debe|envia|envía|enviar|enviar|respond|confirm|firm|complet|rellen|inscri|plazo|fecha límite|podrías|podría|puedes', by: 'antes de|antes del|hasta|hasta el|a más tardar|a más tardar el|fecha límite|plazo|vence|vence el|vencimiento' },
  it: { pay: 'fattura|bolletta|pagament|pagare|importo|affitto|rata', renew: 'scade|scadrà|rinnov|valido fino|valida fino', meet: 'appuntamento|riunione|incontro|colloquio|pranzo|cena|visita|invit|lezione|corso|esame|consegna|prenotazione|ci vediamo', ask: 'per favore|per piacere|si prega|bisogno|dev|invia|mandar|rispond|conferm|firm|compil|iscri|scadenza|termine|potresti|potreste|puoi', by: 'entro|entro il|entro e non oltre il|prima del|prima di|fino al|scadenza|scade il|termine' },
  nl: { pay: '*factuur|*rekening|betal|*betaling|bedrag|huur|premie', renew: 'verloopt|vervalt|verleng|vernieuw|geldig tot', meet: '*afspraak|*vergadering|bijeenkomst|gesprek|lunch|diner|bezoek|uitgenodigd|uitnodig|cursus|les|examen|levering|bezorg|reservering|zie je', ask: 'graag|alsjeblieft|alstublieft|gelieve|moet|nodig|stuur|sturen|reage|antwoord|bevestig|onderteken|invul|aanmeld|deadline|uiterlijk|kun je|kunt u|wil je', by: 'voor|vóór|uiterlijk|uiterlijk op|uiterlijk voor|tot|tot en met|deadline|vervaldatum' },
  'pt': { pay: 'fatura|boleto|pagamento|pagar|valor|vencimento|aluguel|renda|mensalidade', renew: 'expira|vence|renov|válido até|válida até|validade', meet: 'reunião|consulta|encontro|entrevista|almoço|jantar|visita|convid|convite|aula|curso|exame|prova|entrega|reserva|nos vemos|marcad', ask: 'por favor|favor|precis|deve|envi|mand|respond|confirm|assin|preench|inscre|prazo|poderia|pode|podes', by: 'até|até o|até ao|até dia|até o dia|antes de|antes do|prazo|vencimento|vence em' },
  ca: { pay: 'factura|pagament|pagar|import|lloguer|quota', renew: 'caduca|venç|renov|vàlid fins', meet: 'cita|reunió|entrevista|dinar|sopar|visita|invit|convid|classe|taller|examen|lliurament|reserva|ens veiem', ask: 'si us plau|sisplau|necessit|heu de|has de|envi|respon|confirm|sign|omple|inscri|termini|podries|podeu', by: 'abans de|abans del|fins al|fins el|com a màxim el|termini|venç el' },
  gl: { pay: 'factura|pagamento|pagar|importe|aluguer|cota', renew: 'caduca|vence|renov|válido ata', meet: 'cita|reunión|entrevista|xantar|cea|visita|invit|clase|obradoiro|exame|entrega|reserva|vémonos', ask: 'por favor|precis|debe|envia|envía|respond|confirm|asin|cubr|inscri|prazo|poderías|podes', by: 'antes de|antes do|ata|ata o|como moi tarde o|prazo|vence o' },
  sv: { pay: '*faktura|*räkning|betal|*betalning|belopp|hyra|avgift', renew: 'går ut|förfaller|förny|förläng|giltig till|giltigt till', meet: '*möte|träff|intervju|lunch|middag|besök|*tid hos|bokad|bokat|inbjud|bjuder in|kurs|lektion|prov|leverans|ses', ask: 'vänligen|snälla|behöv|måste|skicka|svara|bekräfta|skriv under|fyll i|anmäl|senast|kan du|kan ni|tack om', by: 'senast|senast den|före|före den|innan|till och med|förfallodag|förfallodatum|sista dag|sista dagen' },
  da: { pay: '*faktura|*regning|betal|*betaling|beløb|husleje|kontingent', renew: 'udløber|forny|forlæng|gyldig til|gyldigt til', meet: '*møde|*aftale|samtale|frokost|middag|besøg|inviter|invitation|kursus|undervisning|eksamen|levering|booket|ses', ask: 'venligst|skal|bedes|behøver|brug for|send|svar|bekræft|underskriv|udfyld|tilmeld|senest|frist|kan du|kan i|vil du', by: 'senest|senest den|inden|inden den|før|før den|frist|forfaldsdato|forfalder' },
  nb: { pay: '*faktura|*regning|betal|*betaling|beløp|husleie|kontingent', renew: 'utløper|forny|forleng|gyldig til', meet: '*møte|*avtale|samtale|time hos|lunsj|middag|besøk|inviter|invitasjon|kurs|eksamen|levering|bestilt|sees', ask: 'vennligst|må|bes|trenger|send|svar|bekreft|signer|fyll ut|meld|innen|frist|kan du|kan dere', by: 'innen|innen den|senest|senest den|før|før den|frist|forfallsdato|forfaller' },
  fi: { pay: '*lasku|maksu|maksa|maksetaan|summa|vuokra|eräpäivä', renew: 'vanhen|umpeutuu|uusi |uusimi|voimassa', meet: '*tapaami|tapaaminen|*kokous|haastattelu|lounas|illallinen|vierailu|kutsu|kurssi|koe|toimitus|varattu|varaus|*aika lääk|nähdään', ask: 'pyydä|täytyy|pitää|tarvits|lähet|vasta|vahvista|allekirjoita|täytä|ilmoittaudu|viimeistään|määräaika|voisitko|voitko', by: 'viimeistään|ennen|eräpäivä|määräaika', till: 'mennessä' },
  et: { pay: '*arve|makse|maksa|tasu|summa|üür', renew: 'aegub|lõpeb|uuenda|pikenda|kehtib kuni', meet: 'kohtumi|*koosolek|intervjuu|lõuna|õhtusöök|külastus|kutsu|kursus|eksam|tarne|broneeri|näeme', ask: 'palun|peab|peate|vaja|saada|vasta|kinnita|allkirjasta|täida|registreeri|hiljemalt|tähtaeg|kas saaksid|kas saaksite', by: 'hiljemalt|enne|kuni|tähtaeg' },
  hu: { pay: '*számla|*számlá|fizet|összeg|díj|bérleti', renew: 'lejár|megújít|meghosszabbít|érvényes', meet: 'találkozó|megbeszélés|értekezlet|időpont|interjú|ebéd|vacsora|látogatás|meghív|tanfolyam|óra |vizsga|kiszállítás|foglalás|találkozunk', ask: 'kérem|kérjük|kérlek|szükség|kell|küld|válaszol|erősít|írja alá|írd alá|töltse|töltsd|jelentkez|legkésőbb|határid|tudnád|tudná', by: 'legkésőbb|határidő|határidő:|fizetési határidő', till: 'ig|-ig|előtt' },
  pl: { pay: '*faktur|rachun|płat|zapłat|zapłać|kwot|czynsz|składk', renew: 'wygasa|wygaśnie|odnow|odnów|przedłuż|ważn', meet: 'spotka|wizyt|zebranie|rozmow|obiad|kolacj|zaprasza|zaprosz|kurs|zajęcia|egzamin|dostaw|rezerwacj|widzimy się|umówion', ask: 'prosz|prosimy|musi|należy|potrzeb|wyśl|przesł|prześl|odpowie|potwierd|podpis|wypełn|zapisz|zapisy|termin|czy możesz|czy może', by: 'do|do dnia|przed|najpóźniej|najpóźniej do|termin|termin płatności' },
  cs: { pay: '*faktur|platb|zaplat|uhrad|úhrad|částk|nájem|nájm|poplat', renew: 'vyprší|končí platnost|obnov|prodluž|platí do|platnost do', meet: 'schůz|setkání|pohovor|oběd|večeř|návštěv|pozv|zveme|kurz|zkoušk|doručen|rezervac|objedn|uvidíme', ask: 'prosím|prosíme|musí|potřeb|pošl|zašl|odpov|potvrd|podep|vyplň|přihl|termín|nejpozději|mohl|můžete|můžeš', by: 'do|do dne|před|nejpozději|nejpozději do|termín|splatnost|splatnost do' },
  sk: { pay: '*faktúr|platb|zaplat|uhrad|úhrad|sum|nájom|poplat', renew: 'vyprší|končí platnosť|obnov|predĺž|platí do|platnosť do', meet: 'stretnut|schôdz|pohovor|obed|večer|návštev|pozv|pozýv|kurz|skúšk|doručen|rezervác|objedn|uvidíme', ask: 'prosím|prosíme|mus|potreb|pošl|zašl|odpove|potvrď|podpí|vyplň|prihl|termín|najneskôr|mohl|môžete|môžeš', by: 'do|do dňa|pred|najneskôr|najneskôr do|termín|splatnosť|splatnosť do' },
  ro: { pay: 'factur|plat|plăt|achita|sum|chirie|cotizați', renew: 'expir|reînno|prelung|valabil', meet: 'întâlnir|ședinț|programare|interviu|prânz|cină|vizit|invit|curs|examen|livrare|rezervare|ne vedem', ask: 'vă rog|te rog|vă rugăm|trebuie|nevoie|trimit|răspun|confirm|semna|complet|înscri|termen|ați putea|ai putea|poți', by: 'până|până la|până pe|până în|înainte de|cel târziu|cel târziu până la|termen|termen limită|scadență|scadent' },
  tr: { pay: '*fatura|ödeme|öde|tutar|kira|aidat', renew: 'sona er|süresi dol|yenile|geçerli', meet: 'toplantı|randevu|görüşme|buluş|yemeğ|yemeği|ziyaret|davet|kurs|ders|sınav|teslimat|rezervasyon', ask: 'lütfen|gerek|rica|gönder|yanıt|cevap|onayla|imzala|doldur|kayıt|son tarih|misiniz|mısınız|misin', by: 'en geç|son tarih|son ödeme tarihi|son gün', till: 'tarihine kadar|kadar|\'e kadar|\'a kadar|önce|tarihinden önce' },
  vi: { pay: 'hóa đơn|hoá đơn|thanh toán|số tiền|tiền thuê|học phí', renew: 'hết hạn|gia hạn|có hiệu lực đến', meet: 'cuộc hẹn|lịch hẹn|cuộc họp|họp|phỏng vấn|ăn trưa|ăn tối|gặp|mời|lớp|khóa học|thi|giao hàng|đặt chỗ', ask: 'vui lòng|xin|cần|phải|gửi|trả lời|phản hồi|xác nhận|ký|điền|đăng ký|hạn chót|có thể', by: 'trước|trước ngày|chậm nhất|chậm nhất là|muộn nhất|đến hết ngày|hạn chót|hạn' },
  ga: { pay: 'sonrasc|bille|íoc|íocaíocht|méid|cíos', renew: 'as feidhm|éag|athnua|bailí go', meet: 'coinne|cruinniú|agallamh|lón|dinnéar|cuairt|cuireadh|rang|cúrsa|scrúdú|seachad|áirithint', ask: 'le do thoil|más é do thoil|caith|gá|seol|freagair|dearbhaigh|sínigh|líon|cláraigh|spriocdháta|an féidir', by: 'roimh|faoin|faoi|spriocdháta|go dtí' },
  fy: { pay: '*rekken|*faktuer|betel|bedrach|hier', renew: 'ferrint|ferfalt|ferlingje|fernij|jildich oant', meet: '*ôfspraak|gearkomste|petear|iten|besite|útnoeg|kursus|les|eksamen|levering|reservearring', ask: 'graach|asjebleaft|moat|nedich|stjoer|antwurd|befêstig|ûndertekenje|ynfolje|oanmeld|deadline|uterlik|kinsto', by: 'foar|uterlik|uterlik op|oant|deadline' },
  ru: { pay: '*счёт|*счет|оплат|платеж|платёж|сумм|аренд|квитанц', renew: 'истека|истечет|истечёт|продл|действител', meet: 'встреч|совещани|приём|прием|собеседован|обед|ужин|визит|приглаш|занят|урок|экзамен|доставк|бронирован|увидимся|запись|запис', ask: 'пожалуйста|прошу|просим|нужно|необходимо|должн|отправ|пришл|ответ|подтверд|подпи|заполн|зарегистр|срок|крайний|можете|могли', by: 'до|не позднее|срок|срок до|к|перед|крайний срок' },
  uk: { pay: '*рахун|оплат|платіж|платеж|сум|оренд|квитанц', renew: 'закінчу|спливає|продовж|дійсн', meet: 'зустріч|нарад|прийом|співбесід|обід|вечер|візит|запрош|занят|урок|іспит|екзамен|доставк|бронюван|побачимось|запис', ask: 'будь ласка|прошу|просимо|потрібно|необхідно|повинн|надіш|відповід|підтверд|підпи|заповн|зареєстр|термін|строк|можете|могли', by: 'до|не пізніше|термін|строк|перед|кінцевий термін' },
  be: { pay: '*рахун|аплат|плацеж|сум|арэнд', renew: 'заканчва|сканча|працяг|падоўж|дзейсн', meet: 'сустрэч|нарад|прыём|сумоў|абед|вячэр|візіт|запраш|занят|урок|экзамен|дастаўк|браніраван|запіс', ask: 'калі ласка|прашу|просім|трэба|неабходна|павін|даш|адкаж|пацвер|падпі|запоўн|зарэгістр|тэрмін|можаце|маглі', by: 'да|не пазней|тэрмін|перад' },
  mn: { pay: 'нэхэмжл|төлбөр|төл|дүн|түрээс', renew: 'дуусах|дуусна|сунга|хүчинтэй', meet: 'уулзалт|хурал|ярилцлага|цаг товло|зочл|урилга|урьж|хичээл|шалгалт|хүргэлт|захиалга', ask: 'хүсье|хүсэж|хэрэгтэй|ёстой|илгээ|хариул|баталга|гарын үсэг|бөглө|бүртг|эцсийн хугацаа|болох уу', by: 'эцсийн хугацаа', till: 'өмнө|-ны өмнө|-ний өмнө|хүртэл|-ны дотор|дотор' },
  he: { pay: '*חשבונית|*חשבון|*תשלום|לשלם|*סכום|שכר דירה', renew: '*תוקף|יפוג|פג|לחדש|*חידוש', meet: '*פגישה|*ישיבה|*תור|*ראיון|*ארוחת|*ביקור|*הזמנה|מזמינים|*שיעור|*קורס|*מבחן|*משלוח|ניפגש|נתראה', ask: 'בבקשה|נא|אנא|צריך|צריכה|יש ל|לשלוח|שלח|להשיב|לענות|לאשר|לחתום|למלא|להירשם|*מועד אחרון|תוכל', by: 'עד|עד ל|עד ליום|לפני|לא יאוחר מ|מועד אחרון' },
  ar: { pay: '*فاتورة|*دفع|*سداد|*مبلغ|*إيجار|*قسط', renew: '*تنتهي|*ينتهي|*انتهاء|*تجديد|*صالح', meet: '*موعد|*اجتماع|*مقابلة|*غداء|*عشاء|*زيارة|*دعوة|ندعوك|*درس|*دورة|*امتحان|*توصيل|*حجز|نلتقي', ask: 'يرجى|الرجاء|من فضلك|يجب|نحتاج|أحتاج|*إرسال|أرسل|*الرد|*تأكيد|*توقيع|*تعبئة|*التسجيل|*الموعد النهائي|هل يمكنك', by: 'قبل|حتى|في موعد أقصاه|بحلول|الموعد النهائي|تاريخ الاستحقاق' },
  ja: { pay: '*請求|*支払|*お支払|*振込|*金額|*家賃', renew: '*有効期限|*期限切れ|*更新|*満了', meet: '*予約|*会議|*打ち合わせ|*打合せ|*面接|*面談|*ランチ|*食事|*訪問|*招待|*授業|*講習|*試験|*配達|*お届け|*お会い', ask: '*ください|*下さい|*お願い|*必要|*送付|*返信|*ご返答|*確認|*署名|*記入|*提出|*登録|*締め切り|*締切|*期限', by: '期限|締め切り|締切|支払期限|お支払期限', till: 'まで|までに|迄|以前|の前' },
  ko: { pay: '*청구서|*결제|*납부|*지불|*금액|*임대료', renew: '*만료|*갱신|*유효기간', meet: '*예약|*회의|*미팅|*면접|*점심|*저녁 식사|*방문|*초대|*수업|*강의|*시험|*배송|*약속|*뵙', ask: '*바랍니다|*부탁|*주세요|*주십시오|*필요|*보내|*회신|*답변|*확인|*서명|*작성|*제출|*등록|*마감|*기한', by: '마감|기한|마감일|납부기한', till: '까지|이전|전까지' },
  'zh-CN': { pay: '*账单|*发票|*付款|*支付|*缴费|*金额|*房租', renew: '*到期|*过期|*续期|*续订|*有效期', meet: '*预约|*会议|*开会|*面试|*午餐|*晚餐|*见面|*拜访|*邀请|*课程|*上课|*考试|*送达|*配送|*预订', ask: '*请|*需要|*必须|*提交|*发送|*回复|*确认|*签字|*签署|*填写|*报名|*注册|*截止|*能否|*麻烦', by: '截止|截止日期|截止到|请于|最迟|到期日', till: '前|之前|以前|截止' },
  'zh-TW': { pay: '*帳單|*發票|*付款|*支付|*繳費|*繳款|*金額|*房租', renew: '*到期|*過期|*續期|*續約|*有效期', meet: '*預約|*會議|*開會|*面試|*午餐|*晚餐|*見面|*拜訪|*邀請|*課程|*上課|*考試|*送達|*配送|*預訂', ask: '*請|*需要|*必須|*提交|*寄|*傳送|*回覆|*確認|*簽名|*簽署|*填寫|*報名|*註冊|*截止|*能否|*麻煩', by: '截止|截止日期|截止到|請於|最遲|到期日|繳款期限', till: '前|之前|以前|截止' },
};
// what speaks against it: away until then, an offer, a payment that goes by itself
const NOT = /\b(?:out of (?:the )?office|on vacation|on holiday|away (?:until|from)|be back|office (?:is|will be) closed|unsubscribe|% off|discount|promo(?:tion|code)?|sale ends|offer (?:ends|expires|valid)|coupon|automatic(?:ally)?|autopay|auto-pay|no action (?:is )?(?:needed|required)|abwesend|nicht im büro|im urlaub|rabatt|automatisch|en congé|absent|remise|automatiquement|de vacaciones|descuento|automáticamente|in ferie|sconto|automaticamente|op vakantie|afwezig|korting)\b/i;
const PAST = /\b(?:was|were|had|went|released|happened|took place|met|saw|thanks for (?:coming|joining)|yesterday|last (?:week|time)|gestern|war|waren|hier|était|ayer|estuvo|ieri)\b/i;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// "a|b|*c": the words of all these lists as one expression
const anyOf = (lists) => {
  const all = [...new Set(lists.filter(Boolean).flatMap((l) => l.split('|')))].sort((a, b) => b.length - a.length);
  const starts = all.filter((w) => !w.startsWith('*')).map(esc); const inside = all.filter((w) => w.startsWith('*')).map((w) => esc(w.slice(1)));
  return new RegExp([starts.length && `(?<![\\p{L}\\p{M}])(?:${starts.join('|')})`, inside.length && `(?:${inside.join('|')})`].filter(Boolean).join('|') || '(?!)', 'iu');
};
const cache = new Map();
// the words of English and the person's language
function wordsFor(locale) {
  const l = String(locale || 'en'); const short = l.split('-')[0].toLowerCase();
  const key = short === 'zh' ? (/tw|hk|hant/i.test(l) ? 'zh-TW' : 'zh-CN') : short === 'no' || short === 'nn' ? 'nb' : short;
  if (!cache.has(key)) {
    const own = WORDS[key] || WORDS.en; const both = (k) => anyOf([WORDS.en[k], own[k]]);
    const by = [WORDS.en.by, own.by].flatMap((x) => x.split('|')).sort((a, b) => b.length - a.length).map(esc).join('|');
    const till = own.till && own.till.split('|').sort((a, b) => b.length - a.length).map(esc).join('|');
    cache.set(key, {
      pay: both('pay'), renew: both('renew'), meet: both('meet'), ask: both('ask'),
      by: new RegExp(`(?<![\\p{L}\\p{M}])(?:${by})\\s*:?\\s*(?:(?:the|on|am|den|dem|le|el|il|op|o|a|de|per|:)\\s+)?$`, 'iu'),
      till: till ? new RegExp(`^\\s*(?:\\([^)]*\\))?\\s*(?:${till})`, 'iu') : null,
    });
  }
  return cache.get(key);
}

// ---------------------------------------------------------------- reading
// an Outlook-style answer has the email it answers below its own header lines, without ">" in front
function newText(body) {
  const lines = ownText(body).split('\n');
  for (let i = 0; i < lines.length - 2; i++) {
    const heads = lines.slice(i, i + 5).filter((l) => /^\s*\*?\p{L}[\p{L} ]{1,14}\*?\s?:\*?\s+\S/u.test(l)).length;
    if (heads >= 3 && /^\s*\*?\p{L}[\p{L} ]{1,14}\*?\s?:.*@/u.test(lines[i])) return lines.slice(0, i).join('\n');
    if (/^\s*_{10,}\s*$/.test(lines[i]) && lines.slice(i + 1, i + 3).some((l) => /@/.test(l))) return lines.slice(0, i).join('\n');
    if (/^-- ?$/.test(lines[i])) return lines.slice(0, i).join('\n'); // the signature
  }
  return lines.join('\n');
}
// where sentences and paragraphs end; a dot after a number or a short word ("3. Nov.", "Dr.", "a.m.") doesn't end one
function edges(text) {
  const out = [0];
  for (const m of text.matchAll(/[.!?](?=\s+["“„«(]?\p{Lu}|\s*\n|\s*$)|[。！？]|\n[ \t]*\n/gu)) {
    if (m[0] === '.' && /(?:^|[\s.(])(?:\p{L}{1,3}|\d{1,2})$/u.test(text.slice(Math.max(0, m.index - 6), m.index)) && !/^\.\s*\n/.test(text.slice(m.index, m.index + 3)) && !/\d\s?[ap]\.?m$/i.test(text.slice(Math.max(0, m.index - 6), m.index))) continue;
    out.push(m.index + m[0].length);
  }
  out.push(text.length);
  return out;
}
const tidy = (s) => s.replace(/\s+/g, ' ').trim();
// the words around a date, short enough for the card, whole words, the date always in it
function quoteOf(text, from, to, at, end) {
  const MAX = 180;
  if (to - from > MAX) {
    const a = Math.max(from, Math.min(at - 90, to - MAX)); const b = Math.min(to, Math.max(end, a + MAX));
    const s = text.slice(a, b);
    return `${a > from ? '… ' : ''}${tidy(a > from ? s.replace(/^\S*\s/, '') : s)}${b < to ? ' …' : ''}`;
  }
  return tidy(text.slice(from, to));
}
const minutesOf = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

// The alarms for each kind, in minutes before it (all day: -540 is nine on the day, 900 nine on the day before…), without
// those that would have rung by now; the last one stays in any case
function alarmsFor(kind, date, time, { now, alarm }) {
  const list = { pay: [2340, -540], renew: [19620, 2340], deadline: time ? [1440, 120] : [900, -540], meet: [time ? (alarm == null ? 60 : alarm) : -540] }[kind];
  const [y, m, d] = date.split('-').map(Number);
  const start = new Date(y, m - 1, d).getTime() + (time ? minutesOf(time) * 60000 : 0);
  const ahead = list.filter((n) => start - n * 60000 > now);
  return (ahead.length ? ahead : [Math.min(...list)]).map((minutes) => ({ minutes }));
}

function suggestionOf(mail, opts = {}) {
  const now = opts.now != null ? opts.now : Date.now();
  const title = bareSubject(mail.subject);
  const W = wordsFor(opts.locale);
  const body = newText(String(mail.body || '').slice(0, 20000));
  const text = `${title}\n\n${body}`;
  const ends = edges(text);
  const today = new Date(now); const t = `${String(today.getHours()).padStart(2, '0')}:${String(today.getMinutes()).padStart(2, '0')}`;
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  let best = null;
  for (const c of datesAhead(text, { now, ref: mail.date ? Number(mail.date) : now, locale: opts.locale }).slice(0, 40)) {
    const end = c.index + c.length;
    const from = Math.max(0, ...ends.filter((e) => e <= c.index)); const to = Math.min(...ends.filter((e) => e >= end));
    const hello = /^\s*[^\n]{1,40},[ \t]*\n/.exec(text.slice(from, c.index)); // "Hi Leo,"
    const near = text.slice(Math.max(from, c.index - 240), Math.min(to, end + 200));
    if (NOT.test(near)) continue;
    const by = W.by.test(text.slice(Math.max(from, c.index - 40), c.index)) || (!!W.till && W.till.test(text.slice(end, end + 20)));
    if (c.date === todayKey && (c.time ? c.time <= t : !by)) continue;
    if (c.word && PAST.test(near)) continue;
    // a date that is only "Friday" or "tomorrow" needs a time, or "by" in front of it
    const firm = !c.word || !!c.time || by;
    if (!firm) continue;
    const [pay, renew, meet, ask] = ['pay', 'renew', 'meet', 'ask'].map((k) => W[k].test(near));
    let kind = null; let points = 0;
    if (pay && by) { kind = 'pay'; points = 6; } else if (renew && !c.word) { kind = 'renew'; points = 5; } else if (ask && by) { kind = 'deadline'; points = 5; } else if (by && W.pay.test(title)) { kind = 'pay'; points = 4; } else if (meet && c.time) { kind = 'meet'; points = 4; } else if ((meet || W.meet.test(title)) && (!by || (meet && !pay))) { kind = 'meet'; points = c.time ? 3 : 2; } else if ((c.time || (c.index < title.length && W.meet.test(body.slice(0, 2000)))) && !by) { kind = 'meet'; points = 1; }
    if (kind && (!best || points > best.points)) best = { points, kind, c, quote: quoteOf(text, from + (hello ? hello[0].length : 0), to, c.index, end) };
  }
  if (!best) return null;
  const { kind, c, quote } = best;
  const time = kind === 'pay' || kind === 'renew' ? null : c.time;
  return {
    kind, summary: title || quote.slice(0, 120), date: c.date, time, location: (kind === 'meet' && findLocation(body)) || '', quote,
    alarms: alarmsFor(kind, c.date, time, { now, alarm: opts.alarm }), untilDone: kind !== 'meet',
  };
}

// ---------------------------------------------------------------- what kind of email it is
const head = (headers, name) => [].concat((headers || {})[name] || []).join(' ');
const isBulk = (h) => !!(head(h, 'list-unsubscribe') || head(h, 'list-id') || /\b(bulk|list|junk)\b/i.test(head(h, 'precedence')));
const isAuto = (h) => (/\S/.test(head(h, 'auto-submitted')) && !/^\s*no\b/i.test(head(h, 'auto-submitted'))) || !!(head(h, 'x-autoreply') || head(h, 'x-autorespond')) || /auto_reply/i.test(head(h, 'precedence')) || /multipart\/report/i.test(head(h, 'content-type'));
const idsIn = (s) => [...String(s || '').matchAll(/<([^<>\s]+)>/g)].map((m) => m[1]);
// the emails this one answers (Message-IDs, without the brackets)
const answers = (h) => [...new Set([...idsIn(head(h, 'in-reply-to')), ...idsIn(head(h, 'references'))])];

// waiting: { messageId, to: [addresses], subject }; message: { answers, from (address), mine, auto, subject }
function isAnswer(w, m) {
  if (!m || m.mine || m.auto) return false;
  const id = String(w.messageId || '').replace(/^<|>$/g, '');
  if (id && (m.answers || []).includes(id)) return true;
  // (some programs don't say what they answer: then someone it was sent to, with "Re:" and the same subject)
  const same = (s) => bareSubject(s).replace(/\s+/g, ' ').toLowerCase();
  return !(m.answers || []).length && PREFIX.test(m.subject || '') && w.to.includes(String(m.from || '').toLowerCase()) && !!same(w.subject) && same(m.subject) === same(w.subject);
}

module.exports = { suggestionOf, isBulk, isAuto, answers, isAnswer, alarmsFor, WORDS };
