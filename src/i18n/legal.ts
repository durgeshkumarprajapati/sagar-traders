import type { Locale } from "@/lib/types";

/** Policy pages. {name}, {percent} and {phone} are filled from Settings. Have a lawyer read these before launch. */
export type LegalSlug = "terms" | "refunds" | "delivery" | "privacy";
type Doc = Record<Locale, [heading: string, body: string][]>;

export const legal: Record<LegalSlug, Doc> = {
  terms: {
    en: [
      ["Who we are", "{name} runs this app. We list building materials from independent suppliers in Raipur, take your order and payment, and arrange delivery by the supplier you choose."],
      ["Your account", "You must be 18 or older. Give your correct name and mobile number, and keep your password private. You are responsible for orders placed from your account."],
      ["Rates and quantity", "Rates include GST unless we say otherwise. Suppliers' rates can change at any time, but the rate on your order is fixed once your payment is received. Colour, grade and size can vary slightly between batches."],
      ["Payment", "You can pay the full amount online by UPI, card or net banking through Razorpay. For cash on delivery you must pay at least {percent}% of the order in advance online. The rest is due in cash when the material arrives, before unloading is completed."],
      ["When an order is confirmed", "An order is placed when we receive your payment. The supplier then accepts or refuses it. If it is refused, we may give it to another supplier at the same price to you, or refund everything you paid. We tell you when the supplier changes, and you can cancel for a full refund until the new supplier accepts."],
      ["Checking the material", "Check the quantity and condition of the material before you give the driver your delivery code. Giving the code means you have received the order."],
      ["Ratings", "Rate honestly and politely. We may hide reviews that are abusive, false or not about the order."],
      ["Our responsibility", "Suppliers are responsible for the quality of what they supply. If something is wrong, contact us and we will work with the supplier to put it right. Our own liability for an order is limited to the amount you paid for it, except where the law does not allow such a limit."],
      ["Misuse", "We may block accounts that place false orders, refuse deliveries repeatedly or misuse the app."],
      ["Law", "Indian law applies. Courts in Raipur, Chhattisgarh have jurisdiction."],
      ["Contact", "For any question or complaint, call {phone}."],
    ],
    hi: [
      ["हम कौन हैं", "यह ऐप {name} चलाता है। हम रायपुर के स्वतंत्र सप्लायर की निर्माण सामग्री दिखाते हैं, आपका ऑर्डर और भुगतान लेते हैं और आपके चुने सप्लायर से डिलीवरी कराते हैं।"],
      ["आपका खाता", "आपकी उम्र 18 साल या ज़्यादा होनी चाहिए। सही नाम और मोबाइल नंबर दें और पासवर्ड किसी को न बताएँ। आपके खाते से हुए ऑर्डर की ज़िम्मेदारी आपकी है।"],
      ["रेट और मात्रा", "जब तक अलग से न लिखा हो, रेट में GST शामिल है। सप्लायर के रेट कभी भी बदल सकते हैं, पर भुगतान मिलते ही आपके ऑर्डर का रेट तय हो जाता है। अलग-अलग लॉट में रंग, ग्रेड और साइज़ थोड़ा बदल सकता है।"],
      ["भुगतान", "आप Razorpay से UPI, कार्ड या नेट बैंकिंग द्वारा पूरा भुगतान कर सकते हैं। डिलीवरी पर नकद के लिए ऑर्डर का कम से कम {percent}% पहले ऑनलाइन देना होगा। बाकी रकम सामग्री आने पर, उतारने का काम पूरा होने से पहले नकद देनी होगी।"],
      ["ऑर्डर कब पक्का होता है", "भुगतान मिलते ही ऑर्डर हो जाता है। फिर सप्लायर उसे मानता या मना करता है। मना होने पर हम उसी दाम पर दूसरे सप्लायर को ऑर्डर दे सकते हैं या आपका पूरा पैसा वापस करते हैं। सप्लायर बदलने पर हम आपको बताते हैं, और नए सप्लायर के मानने से पहले आप कैंसिल करके पूरा पैसा वापस ले सकते हैं।"],
      ["सामग्री की जाँच", "ड्राइवर को डिलीवरी कोड देने से पहले मात्रा और हालत जाँच लें। कोड देने का मतलब है कि आपको ऑर्डर मिल गया।"],
      ["रेटिंग", "ईमानदारी और शालीनता से रेटिंग दें। अपमानजनक, झूठी या ऑर्डर से असंबंधित राय हम छिपा सकते हैं।"],
      ["हमारी ज़िम्मेदारी", "सामग्री की गुणवत्ता की ज़िम्मेदारी सप्लायर की है। कुछ गलत हो तो हमसे संपर्क करें, हम सप्लायर से मिलकर उसे ठीक कराएँगे। किसी ऑर्डर पर हमारी अपनी देनदारी आपके दिए पैसे तक सीमित है, सिवाय उन मामलों के जहाँ कानून ऐसी सीमा की इजाज़त नहीं देता।"],
      ["गलत इस्तेमाल", "झूठे ऑर्डर करने, बार-बार डिलीवरी लेने से मना करने या ऐप का गलत इस्तेमाल करने वाले खाते हम ब्लॉक कर सकते हैं।"],
      ["कानून", "भारत का कानून लागू होगा। रायपुर, छत्तीसगढ़ के न्यायालयों का अधिकार क्षेत्र होगा।"],
      ["संपर्क", "किसी भी सवाल या शिकायत के लिए {phone} पर कॉल करें।"],
    ],
  },
  refunds: {
    en: [
      ["Cancelling before the supplier accepts", "You can cancel in the app at no cost until the supplier accepts the order. We refund everything you paid."],
      ["Cancelling after the supplier accepts", "Call {phone}. If the material has not left yet, we will cancel and refund you. If it has already left, the delivery charge may be kept."],
      ["If the supplier refuses", "We look for another supplier at the same price to you. If none is free, or you do not want to wait, we refund everything you paid."],
      ["Wrong, damaged or short material", "Tell the driver and call us before giving the delivery code. If you find a problem later, call within 24 hours with photos. After checking, we will arrange a replacement or a refund. Opened bags, and material that has been cut, mixed or used, cannot be returned."],
      ["How refunds are paid", "Refunds go back to the UPI ID, card or account you paid from. After we send a refund, banks usually take 5 to 7 working days."],
    ],
    hi: [
      ["सप्लायर के मानने से पहले कैंसिल", "जब तक सप्लायर ऑर्डर न माने, आप ऐप में बिना खर्च कैंसिल कर सकते हैं। हम पूरा पैसा वापस करते हैं।"],
      ["सप्लायर के मानने के बाद कैंसिल", "{phone} पर कॉल करें। सामग्री नहीं निकली है तो हम कैंसिल करके पैसा वापस करेंगे। निकल चुकी है तो डिलीवरी चार्ज काटा जा सकता है।"],
      ["सप्लायर मना करे तो", "हम उसी दाम पर दूसरा सप्लायर ढूँढते हैं। कोई न मिले या आप इंतज़ार न करना चाहें तो पूरा पैसा वापस करते हैं।"],
      ["गलत, खराब या कम सामग्री", "डिलीवरी कोड देने से पहले ड्राइवर को बताएँ और हमें कॉल करें। बाद में दिक्कत दिखे तो 24 घंटे के अंदर फ़ोटो के साथ कॉल करें। जाँच के बाद हम सामग्री बदलेंगे या पैसा वापस करेंगे। खुली बोरी और कटी, मिलाई या इस्तेमाल की गई सामग्री वापस नहीं होगी।"],
      ["रिफंड कैसे मिलता है", "पैसा उसी UPI ID, कार्ड या खाते में वापस जाता है जिससे आपने भुगतान किया था। भेजने के बाद बैंक को आम तौर पर 5 से 7 कामकाजी दिन लगते हैं।"],
    ],
  },
  delivery: {
    en: [
      ["Where we deliver", "Only to the Raipur PIN codes listed on our About us page."],
      ["Normal and urgent", "Each supplier shows how many hours normal and urgent delivery take, and what they cost. The time starts when the supplier accepts your order."],
      ["Delays", "Traffic, rain, truck entry timings and road closures can delay a delivery. If your order is late, call the supplier or us."],
      ["At the site", "Someone must be at the site to receive the material. The road must be wide enough for the vehicle. The delivery charge covers bringing the material to the site by road. Carrying it to upper floors is not included."],
      ["Delivery code", "Your order page shows a 4-digit code. Give it to the driver only after checking the material and paying any cash due."],
      ["Returns: wrong, damaged or short material", "Check the material before you give the delivery code. If something is wrong, tell the driver and call us at once. If you find it later, open the order in the app within 24 hours of delivery, tap \"Report a problem\" and add photos, or call {phone}. Keep the material as it is until we reply."],
      ["What happens next", "We check your report with the supplier and reply on your order page. Then we arrange a replacement, the missing quantity or a refund. If the mistake was the supplier's, you do not pay for taking the material back or for bringing the replacement."],
      ["If you ordered too much or changed your mind", "Correct material is not normally taken back after delivery. If it is unopened and unused, call {phone} and we will ask the supplier. If the supplier agrees, you may have to pay for the transport back."],
      ["What cannot be returned", "Opened bags, and material that has been cut, mixed or used, cannot be returned. Small differences in colour, grade or size between batches are normal and are not a defect."],
      ["Refund for a return", "Refunds go back to the UPI ID, card or account you paid from. After we send a refund, banks usually take 5 to 7 working days. For cancelling an order before delivery, see Cancellation and refunds."],
    ],
    hi: [
      ["हम कहाँ डिलीवर करते हैं", "सिर्फ़ रायपुर के उन पिन कोड पर जो हमारे बारे में पेज पर दिए हैं।"],
      ["सामान्य और अर्जेंट", "हर सप्लायर दिखाता है कि सामान्य और अर्जेंट डिलीवरी में कितने घंटे और कितना खर्च लगेगा। समय सप्लायर के ऑर्डर मानने से शुरू होता है।"],
      ["देरी", "ट्रैफ़िक, बारिश, ट्रक के प्रवेश का समय और बंद रास्तों से देरी हो सकती है। ऑर्डर लेट हो तो सप्लायर या हमें कॉल करें।"],
      ["साइट पर", "सामग्री लेने के लिए साइट पर कोई होना चाहिए। रास्ता गाड़ी के लिए चौड़ा होना चाहिए। डिलीवरी चार्ज सड़क से साइट तक सामग्री लाने का है। ऊपर की मंज़िल तक ले जाना शामिल नहीं है।"],
      ["डिलीवरी कोड", "ऑर्डर पेज पर 4 अंकों का कोड दिखता है। सामग्री जाँचने और बाकी नकद देने के बाद ही ड्राइवर को बताएँ।"],
      ["वापसी: गलत, खराब या कम सामग्री", "डिलीवरी कोड देने से पहले सामग्री जाँच लें। कुछ गलत हो तो ड्राइवर को बताएँ और हमें तुरंत कॉल करें। बाद में पता चले तो डिलीवरी के 24 घंटे के अंदर ऐप में ऑर्डर खोलें, \"शिकायत करें\" दबाएँ और फ़ोटो लगाएँ, या {phone} पर कॉल करें। हमारे जवाब तक सामग्री को वैसा ही रखें।"],
      ["इसके बाद क्या होगा", "हम सप्लायर के साथ आपकी शिकायत जाँचते हैं और आपके ऑर्डर पेज पर जवाब देते हैं। फिर हम सामग्री बदलवाते हैं, कम मात्रा पूरी कराते हैं या पैसा वापस करते हैं। गलती सप्लायर की हो तो सामग्री वापस ले जाने या बदली हुई सामग्री लाने का खर्च आपको नहीं देना होगा।"],
      ["ज़्यादा मँगा लिया या मन बदल गया", "सही सामग्री डिलीवरी के बाद आम तौर पर वापस नहीं ली जाती। सामग्री खुली या इस्तेमाल की हुई न हो तो {phone} पर कॉल करें, हम सप्लायर से पूछेंगे। सप्लायर मान जाए तो वापस ले जाने का भाड़ा आपको देना पड़ सकता है।"],
      ["क्या वापस नहीं होगा", "खुली बोरी और कटी, मिलाई या इस्तेमाल की गई सामग्री वापस नहीं होगी। अलग-अलग लॉट में रंग, ग्रेड या साइज़ का थोड़ा फ़र्क सामान्य है, इसे खराबी नहीं माना जाएगा।"],
      ["वापसी का पैसा", "पैसा उसी UPI ID, कार्ड या खाते में वापस जाता है जिससे आपने भुगतान किया था। भेजने के बाद बैंक को आम तौर पर 5 से 7 कामकाजी दिन लगते हैं। डिलीवरी से पहले ऑर्डर कैंसिल करने के लिए \"कैंसिल और रिफंड\" देखें।"],
    ],
  },
  privacy: {
    en: [
      ["What we collect", "Your name, mobile number, site address, orders, ratings and, if you give them, your email and GSTIN. The supplier may add a photo of the delivery or the weighbridge slip. If you turn on notifications, we store the address your browser gives us for sending them."],
      ["What we do not collect", "We never see or store your card number, UPI PIN or bank password. Razorpay handles payments."],
      ["Who sees it", "The supplier you order from sees the name, mobile number and address for that order. Razorpay receives the details needed for your payment. WhatsApp delivers your invoice. If you forget your password, our email service (such as Gmail) delivers the code to your email. If the code goes by SMS, Twilio receives your mobile number. We do not sell your information. If you search by voice, your phone's or browser's own speech service (such as Google or Apple) turns your voice into words. We never receive or keep the recording. Searches that find nothing are kept as words only, without your name."],
      ["How long we keep it", "We keep order and invoice records for as long as tax law requires. Notifications are deleted after 90 days."],
      ["Cookies", "We use cookies only to keep you signed in and to remember your language. Your cart is stored on your own device."],
      ["Your choices", "You can correct your name in the app and turn off notifications at any time. To get a copy of your information, correct it or delete your account, call {phone}."],
    ],
    hi: [
      ["हम क्या लेते हैं", "आपका नाम, मोबाइल नंबर, साइट का पता, ऑर्डर, रेटिंग और अगर आप दें तो ईमेल और GSTIN। सप्लायर डिलीवरी या धर्मकाँटा पर्ची की फ़ोटो जोड़ सकता है। नोटिफिकेशन चालू करने पर हम उन्हें भेजने के लिए आपके ब्राउज़र का दिया पता रखते हैं।"],
      ["हम क्या नहीं लेते", "हम आपका कार्ड नंबर, UPI PIN या बैंक पासवर्ड न देखते हैं, न रखते हैं। भुगतान Razorpay संभालता है।"],
      ["यह किसे दिखता है", "जिस सप्लायर से आप ऑर्डर करते हैं उसे उस ऑर्डर का नाम, मोबाइल नंबर और पता दिखता है। Razorpay को भुगतान के लिए ज़रूरी जानकारी जाती है। WhatsApp आपका बिल पहुँचाता है। पासवर्ड भूलने पर कोड हमारी ईमेल सेवा (जैसे Gmail) से आपके ईमेल पर आता है। SMS से भेजने पर आपका मोबाइल नंबर Twilio को जाता है। हम आपकी जानकारी नहीं बेचते। आवाज़ से खोजने पर आपके फ़ोन या ब्राउज़र की अपनी सेवा (जैसे Google या Apple) आवाज़ को शब्दों में बदलती है। रिकॉर्डिंग हमारे पास न आती है, न रखी जाती है। जिस खोज में कुछ नहीं मिलता, उसके सिर्फ़ शब्द रखे जाते हैं, आपका नाम नहीं।"],
      ["कितने समय तक रखते हैं", "ऑर्डर और बिल का रिकॉर्ड टैक्स कानून के अनुसार ज़रूरी समय तक रखते हैं। सूचनाएँ 90 दिन बाद मिटा दी जाती हैं।"],
      ["कुकी", "कुकी सिर्फ़ आपको साइन इन रखने और भाषा याद रखने के लिए हैं। कार्ट आपके अपने फ़ोन में रहती है।"],
      ["आपके विकल्प", "आप ऐप में नाम ठीक कर सकते हैं और नोटिफिकेशन कभी भी बंद कर सकते हैं। अपनी जानकारी की कॉपी पाने, उसे ठीक कराने या खाता हटवाने के लिए {phone} पर कॉल करें।"],
    ],
  },
};
