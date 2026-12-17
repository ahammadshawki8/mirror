// A family's private status page. The link carries one code; the hospital's server
// answers with this family's own progress only, never another family's.
import { createKip } from "./js/kip.js";

const T = {
  en: {
    dir: "ltr", for: "For {name}'s family",
    waiting: ["Looking for a match", "{name} is registered at {hospital}. We are looking for a kidney swap with other hospitals."],
    proposed: ["A swap has been found", "A loop of {n} transplants across {h} hospitals is being checked. {c} of {h} hospitals have confirmed so far."],
    confirmed: ["Your loop is confirmed", "All {h} hospitals confirmed the loop. Your transplant team will call you about the next steps."],
    withdrawn: ["No longer registered", "This pair is no longer in the exchange. Your transplant team can tell you more."],
    invalid: ["This link does not work", "Ask your transplant team for a new link."],
    steps: ["Registered", "Swap found", "All hospitals confirmed"],
    privacy: "The donor's tissue type never left {hospital}. Other hospitals only ever saw a code and a yes or no.",
    since: "Registered on {date}",
    surgery: "Planned surgery day: {date}",
    legal: "Research prototype. Fictional hospital, synthetic patients.",
  },
  ar: {
    dir: "rtl", for: "إلى عائلة {name}",
    waiting: ["نبحث عن تطابق", "تم تسجيل {name} في {hospital}. نبحث عن تبادل كلى مع مستشفيات أخرى."],
    proposed: ["وُجد تبادل محتمل", "يجري التحقق من حلقة من {n} عمليات زرع عبر {h} مستشفيات. أكّد {c} من {h} مستشفيات حتى الآن."],
    confirmed: ["تم تأكيد حلقتكم", "أكّدت جميع المستشفيات ({h}) الحلقة. سيتصل بكم فريق الزرع بشأن الخطوات التالية."],
    withdrawn: ["لم يعد مسجّلاً", "لم يعد هذا الزوج ضمن التبادل. يمكن لفريق الزرع إخباركم بالمزيد."],
    invalid: ["هذا الرابط لا يعمل", "اطلبوا رابطاً جديداً من فريق الزرع."],
    steps: ["تم التسجيل", "وُجد تبادل", "أكّدت كل المستشفيات"],
    privacy: "لم تغادر بيانات أنسجة المتبرع {hospital}. لم ترَ المستشفيات الأخرى سوى رمز وإجابة بنعم أو لا.",
    since: "تاريخ التسجيل {date}",
    surgery: "موعد العملية المخطط: {date}",
    legal: "نموذج بحثي. مستشفى خيالي ومرضى افتراضيون.",
  },
  pt: {
    dir: "ltr", for: "Para a família de {name}",
    waiting: ["À procura de compatibilidade", "O registo de {name} está ativo em {hospital}. Procuramos uma troca de rins com outros hospitais."],
    proposed: ["Foi encontrada uma troca", "Está a ser verificado um ciclo de {n} transplantes em {h} hospitais. {c} de {h} hospitais já confirmaram."],
    confirmed: ["O vosso ciclo está confirmado", "Os {h} hospitais confirmaram o ciclo. A vossa equipa de transplante vai contactar-vos sobre os próximos passos."],
    withdrawn: ["Já não está registado", "Este par já não faz parte da troca. A vossa equipa de transplante pode dar mais informações."],
    invalid: ["Esta ligação não funciona", "Peça uma nova ligação à vossa equipa de transplante."],
    steps: ["Registado", "Troca encontrada", "Todos os hospitais confirmaram"],
    privacy: "O tipo de tecido do dador ficou sempre em {hospital}. Os outros hospitais só viram um código e um sim ou não.",
    since: "Registado em {date}",
    surgery: "Dia previsto da cirurgia: {date}",
    legal: "Protótipo de investigação. Hospital fictício, doentes sintéticos.",
  },
  bn: {
    dir: "ltr", for: "{name}-এর পরিবারের জন্য",
    waiting: ["মিল খোঁজা হচ্ছে", "{hospital}-এ {name}-এর নিবন্ধন সক্রিয় আছে। আমরা অন্য হাসপাতালগুলোর সাথে কিডনি বিনিময় খুঁজছি।"],
    proposed: ["একটি বিনিময় পাওয়া গেছে", "{h}টি হাসপাতাল জুড়ে {n}টি প্রতিস্থাপনের একটি চক্র যাচাই করা হচ্ছে। {h}টির মধ্যে {c}টি হাসপাতাল নিশ্চিত করেছে।"],
    confirmed: ["আপনাদের চক্র নিশ্চিত হয়েছে", "সব {h}টি হাসপাতাল চক্রটি নিশ্চিত করেছে। পরবর্তী ধাপ নিয়ে আপনাদের প্রতিস্থাপন দল যোগাযোগ করবে।"],
    withdrawn: ["আর নিবন্ধিত নেই", "এই জুটি আর বিনিময়ে নেই। আপনাদের প্রতিস্থাপন দল বিস্তারিত জানাতে পারবে।"],
    invalid: ["এই লিংকটি কাজ করছে না", "আপনাদের প্রতিস্থাপন দলের কাছে নতুন লিংক চান।"],
    steps: ["নিবন্ধিত", "বিনিময় পাওয়া গেছে", "সব হাসপাতাল নিশ্চিত করেছে"],
    privacy: "দাতার টিস্যুর ধরন কখনো {hospital}-এর বাইরে যায়নি। অন্য হাসপাতালগুলো শুধু একটি কোড আর হ্যাঁ বা না দেখেছে।",
    since: "নিবন্ধনের তারিখ {date}",
    surgery: "পরিকল্পিত অস্ত্রোপচারের দিন: {date}",
    legal: "গবেষণা প্রোটোটাইপ। কাল্পনিক হাসপাতাল, কৃত্রিম রোগী।",
  },
};

const $ = (s) => document.querySelector(s);
const kip = createKip({ size: 64, mood: "idle", label: "Kip" });
$("#fam-kip").append(kip);

let data = null;
let lang = localStorage.getItem("mirror.familyLang") || document.body.dataset.lang || "en";
if (!T[lang]) lang = "en";

function fill(text, vars) {
  const num = new Intl.NumberFormat(lang);
  return text.replace(/\{(\w+)\}/g, (_, k) => (typeof vars[k] === "number" ? num.format(vars[k]) : vars[k] ?? ""));
}

function render() {
  const t = T[lang];
  document.documentElement.lang = lang;
  document.documentElement.dir = t.dir;
  for (const b of document.querySelectorAll("[data-l]")) b.setAttribute("aria-pressed", String(b.dataset.l === lang));
  $("#fam-legal").textContent = t.legal;
  if (!data) return;
  if (!data.ok) {
    $("#fam-for").textContent = "";
    [$("#fam-title").textContent, $("#fam-msg").textContent] = t.invalid;
    $("#fam-steps").hidden = true;
    $("#fam-privacy").hidden = true;
    kip.setMood("concerned");
    return;
  }
  const vars = { name: data.firstName, hospital: data.hospital.name, n: data.loop?.size ?? 0, h: data.loop?.hospitals ?? 0, c: data.loop?.confirmed ?? 0 };
  $("#fam-for").textContent = fill(t.for, vars);
  const [title, msg] = t[data.status] || t.waiting;
  $("#fam-title").textContent = title;
  $("#fam-msg").textContent = fill(msg, vars);
  const stage = { waiting: 0, proposed: 1, confirmed: 2, withdrawn: -1 }[data.status] ?? 0;
  [...$("#fam-steps").children].forEach((li, i) => {
    li.textContent = t.steps[i];
    li.className = i < stage || (stage === 2 && i === 2) ? "done" : i === stage ? "now" : "";
  });
  $("#fam-steps").hidden = stage < 0;
  $("#fam-privacy").textContent = fill(t.privacy, vars);
  const long = (d) => new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone: "UTC" }).format(new Date(d));
  $("#fam-since").textContent = fill(t.since, { date: long(data.since) });
  $("#fam-surgery").hidden = !data.loop?.surgeryDate;
  if (data.loop?.surgeryDate) $("#fam-surgery").textContent = fill(t.surgery, { date: long(`${data.loop.surgeryDate}T00:00:00Z`) });
  kip.setMood({ waiting: "idle", proposed: "thinking", confirmed: "happy", withdrawn: "concerned" }[data.status] || "idle");
}

for (const b of document.querySelectorAll("[data-l]")) {
  b.addEventListener("click", () => {
    lang = b.dataset.l;
    localStorage.setItem("mirror.familyLang", lang);
    render();
  });
}

const code = new URLSearchParams(location.search).get("c") || "";
render();
fetch(`/api/family/${encodeURIComponent(code)}`)
  .then((r) => r.json())
  .catch(() => ({ ok: false }))
  .then((d) => {
    data = d;
    render();
  });
