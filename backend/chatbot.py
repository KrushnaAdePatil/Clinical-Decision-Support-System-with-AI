"""Project guide chatbot: offline, retrieval-based, cannot invent answers.

How it answers:
  1. Case questions ("why is this the top finding?", "why urgent?") when the page sends a case id:
     the answer is built from that case's actual result.
  2. Otherwise the closest entries of backend/chat_knowledge.json, found by TF-IDF cosine similarity
     (word and character n-grams, so small typos still match).
  3. If nothing matches well enough, it says so and suggests topics.

Numbers in the knowledge base ({xray_auroc}, ...) are filled from models/*.json at start-up,
so the chatbot always quotes the same results as the Evaluation page.
"""

import html
import json
import re
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "models"
MIN_SCORE = 0.16


class _Defaults(dict):
    def __missing__(self, key):
        return "n/a"


def _load(name):
    f = MODELS / name
    return json.loads(f.read_text()) if f.exists() else {}


def _numbers():
    m, n, it = _load("metrics.json"), _load("normal_metrics.json"), _load("image_training.json")
    v = _Defaults()
    t = m.get("test") or m
    c = t.get("conditions", {})
    f3 = lambda x: f"{x:.3f}"  # noqa: E731
    pc = lambda x: f"{x * 100:.1f}%"  # noqa: E731
    if c:
        v.update(xray_auroc=f3(c["xray_only"]["macro_auroc"]), fused_auroc=f3(c["xray_symptoms"]["macro_auroc"]),
                 xray_top1=pc(c["xray_only"]["top1_hit"]), xray_top3=pc(c["xray_only"]["top3_hit"]),
                 fused_top1=pc(c["xray_symptoms"]["top1_hit"]), fused_top3=pc(c["xray_symptoms"]["top3_hit"]),
                 shuffled=f3(c["xray_shuffled"]["macro_auroc"]), symptoms_only=f3(c["symptoms_only"]["macro_auroc"]),
                 pneumonia_xray=f3(c["xray_only"]["per_class_auroc"]["Pneumonia"]),
                 pneumonia_fused=f3(c["xray_symptoms"]["per_class_auroc"]["Pneumonia"]))
        g = t.get("gain_xray_symptoms_minus_xray_only", {})
        if g:
            v.update(gain=f3(g["macro_auroc"]), gain_lo=f3(g["ci95"][0]), gain_hi=f3(g["ci95"][1]))
        v.update(test_images=f"{t.get('test_images', 0):,}", test_patients=f"{t.get('test_patients', 0):,}")
    if it:
        v["val_auroc"] = f3(it["best_val_macro_auroc"])
    if n:
        v.update(normal_xray_auroc=f3(n["test"]["xray_only"]["auroc"]), normal_fused_auroc=f3(n["test"]["xray_symptoms"]["auroc"]),
                 pool_normal_total=f"{n['pool_normal'] + n['test_normal'] + n.get('normals_excluded_from_test_other_era', 0):,}")
        app = n["test"].get("xray_symptoms_at_app_cutoff")
        if app:
            v.update(normal_sens_app=f"{app['sensitivity_normal'] * 100:.0f}%", normal_abn_app=f"{(1 - app['specificity_normal']) * 100:.0f}%")
    else:
        v["pool_normal_total"] = "no"
    return v


def _plain(s):
    return re.sub(r"<[^>]+>", " ", s)


class ProjectGuide:
    def __init__(self, engine=None, get_case=None):
        """engine: the CDSS (to recompute a case); get_case: backend.database.get_case."""
        self.engine, self.get_case = engine, get_case
        numbers = _numbers()
        self.entries = json.loads((Path(__file__).parent / "chat_knowledge.json").read_text())
        for e in self.entries:
            e["a"] = e["a"].format_map(numbers)
        self.by_id = {e["id"]: e for e in self.entries}
        # Questions count three times as much as the answer text.
        docs = [" ".join(e["q"] * 3) + " " + e["topic"] + " " + _plain(e["a"]) for e in self.entries]
        self.vec = FeatureUnion([
            ("word", TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, stop_words="english")),
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)),
        ])
        self.matrix = self.vec.fit_transform(docs)
        self.matrix = self.matrix.multiply(1 / np.sqrt(self.matrix.multiply(self.matrix).sum(1))).tocsr()

    # ------------------------------------------------------------------ public
    def suggestions(self, on_case=False):
        base = ["What does this system do?", "Do symptoms really improve accuracy?", "How is the next question chosen?",
                "What are Grad-CAM, LIME and SHAP?", "Can it recognise a normal X-ray?", "What are the limitations?"]
        return (["Why is this the top finding?", "Why this urgency level?", "Explain this result"] + base[:3]) if on_case else base

    def reply(self, message: str, case_id=None) -> dict:
        message = (message or "").strip()[:500]
        if not message:
            return self._out("Ask me anything about the project.", [], "empty")
        if case_id is not None and self.engine is not None:
            ans = self._case_answer(message, case_id)
            if ans:
                return ans
        q = self.vec.transform([message])
        q = q.multiply(1 / max(1e-9, float(np.sqrt(q.multiply(q).sum())))).tocsr()
        scores = (self.matrix @ q.T).toarray().ravel()
        order = np.argsort(-scores)
        best = self.entries[order[0]]
        if scores[order[0]] < MIN_SCORE:
            topics = [self.entries[i] for i in order[:3]]
            return self._out("I don't have an answer for that. I can explain the project's data, models, results, "
                             "explanations, novelty and limitations. Maybe one of these?", topics, "fallback")
        related = [self.by_id[r] for r in best.get("related", []) if r in self.by_id][:3]
        return self._out(best["a"], related, "knowledge", topic=best["topic"])

    # ------------------------------------------------------------------ helpers
    @staticmethod
    def _label(e):
        q = e["q"][0]
        for a, b in (("shap", "SHAP"), ("lime", "LIME"), ("grad-cam", "Grad-CAM"), ("auroc", "AUROC"), ("cdss", "CDSS"),
                     ("xai", "XAI"), ("tb", "TB"), ("cnn", "CNN"), ("nih", "NIH"), ("imagenet", "ImageNet")):
            q = re.sub(rf"\b{re.escape(a)}\b", b, q)
        return q[0].upper() + q[1:] + "?"

    def _out(self, answer, related, source, topic=None):
        return {"answer": answer, "source": source, "topic": topic,
                "related": [{"id": e["id"], "question": self._label(e)} for e in related]}

    def _case_answer(self, message, case_id):
        m = message.lower()
        intent = None
        if re.search(r"\b(urgen|priority|routine|triage|severity)", m):
            intent = "urgency"
        elif re.search(r"\b(test|workup|investigation)", m) and re.search(r"\b(this|here|which|what|suggest)", m):
            intent = "tests"
        elif re.search(r"\b(normal|healthy)\b", m) and re.search(r"\b(this|is it|patient|x-?ray)\b", m):
            intent = "normal"
        elif re.search(r"\b(next|ask|question)\b", m) and re.search(r"\b(what|which|should)\b", m):
            intent = "question"
        elif re.search(r"\b(why|explain|summar|result|top|first|lead|most likely|this case|diagnos)", m) and \
                re.search(r"\b(this|here|top|first|lead|most likely|result|case|patient|report)\b", m):
            intent = "why"
        if intent is None:
            return None
        case = self.get_case(int(case_id)) if self.get_case else None
        if case is None:
            return None
        r = self.engine.assess(case["image_logits"], case["answers"])
        e = html.escape
        lead, xl, sh = r["lead"], r["xray_lead"], r["shap"]
        nrm = r.get("normal")

        if intent == "urgency":
            reasons = "".join(f"<li><b>{e(x['level'])}</b>: {e(x['reason'])}</li>" for x in r["triage"]["reasons"])
            text = f"This case is <b>{e(r['triage']['level'])}</b> because of these rules:<ul>{reasons}</ul>" \
                   "Each disease has a danger tier, and probabilities above set thresholds or red-flag symptom combinations raise the level."
            return self._out(text, [self.by_id["urgency"]], "case")
        if intent == "tests":
            tests = "".join(f"<li><b>{e(t['test'])}</b>: {e(t['why'])}</li>" for t in r["workup"]["tests"])
            return self._out(f"Suggested for this case:<ul>{tests}</ul>", [self.by_id["tests"]], "case")
        if intent == "question":
            qs = r["next_questions"]["questions"]
            if not qs:
                return self._out("All questions are answered for this case.", [], "case")
            q = qs[0]
            text = (f"Ask next: <b>{e(q['label'])}?</b> It has the highest expected information gain "
                    f"({q['info_gain_bits']:.3f} bits) for telling apart "
                    f"{e(', '.join(c['disease'].replace('_', ' ') for c in r['next_questions']['top_candidates']))}. "
                    f"If yes, the lead becomes {e(q['if_yes']['lead'].replace('_', ' '))}; if no, {e(q['if_no']['lead'].replace('_', ' '))}.")
            return self._out(text, [self.by_id["next_question"]], "case")
        if intent == "normal":
            if not nrm:
                return self._out("This case was saved before the normal check was added, so it has no normal score.", [self.by_id["normal"]], "case")
            text = (f"Chance this X-ray is normal: <b>{nrm['final']:.1f}%</b> with the answers given "
                    f"({nrm['xray']:.1f}% from the X-ray alone). "
                    + ("It is treated as <b>no significant abnormality</b>." if nrm["likely_normal"]
                       else "It is treated as <b>abnormal</b>, so the disease ranking applies."))
            return self._out(text, [self.by_id["normal"]], "case")

        # why / explain
        parts = []
        if nrm and nrm["likely_normal"]:
            parts.append(f"The X-ray most likely shows <b>no significant abnormality</b> ({nrm['final']:.1f}%). "
                         f"If there is one, the most likely is {e(lead['label'])} ({lead['final']:.1f}%).")
        else:
            parts.append(f"<b>{e(lead['label'])}</b> is at the top with {lead['final']:.1f}%.")
        if lead["disease"] != xl["disease"]:
            parts.append(f"The X-ray alone ranked {e(xl['label'])} first ({xl['xray']:.1f}%); the symptoms moved {e(lead['label'])} up "
                         f"from {lead['xray']:.1f}%.")
        else:
            parts.append(f"The X-ray alone already ranked it first ({lead['xray']:.1f}%).")
        parts.append(f"SHAP breakdown for {e(lead['label'])}: average patient {sh['base_probability']:.1f}% → X-ray evidence "
                     f"{sh['xray_total']:+.2f} → symptom evidence {sh['symptom_total']:+.2f} (log-odds) → {sh['final_probability']:.1f}%.")
        top = [i for i in sh["items"][:4]]
        if top:
            parts.append("Biggest contributors: " + ", ".join(f"{e(i['feature'])} ({i['shap']:+.2f})" for i in top) + ".")
        parts.append("The Grad-CAM and LIME images in the report show where on the X-ray the model found its evidence.")
        return self._out(" ".join(parts), [self.by_id["shap"], self.by_id["gradcam"]], "case")
