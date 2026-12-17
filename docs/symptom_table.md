# Simulated symptom model: P(symptom | disease)

Noisy-OR model, see ml/symptoms.py. 'Background' = probability the symptom is present for an unrelated reason. Each answer is independently unknown with probability 0.15.

| Symptom | Background | Atelectasis | Cardiomegaly | Consolidation | Edema | Effusion | Emphysema | Fibrosis | Infiltration | Mass | Nodule | Pleural Thickening | Pneumonia | Pneumothorax |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Fever | 0.16 | 0.075 | – | 0.275 | – | 0.1 | – | – | 0.2 | – | – | – | 0.375 | – |
| Productive cough | 0.20 | – | – | 0.25 | 0.075 | – | 0.2 | – | 0.175 | – | – | – | 0.325 | – |
| Dry cough | 0.24 | – | – | – | – | – | – | 0.325 | 0.125 | 0.175 | – | – | 0.075 | – |
| Breathlessness, recent | 0.16 | 0.15 | – | 0.225 | 0.325 | 0.225 | – | – | 0.2 | – | – | – | 0.3 | 0.35 |
| Breathlessness, long-standing | 0.20 | – | 0.225 | – | 0.1 | 0.1 | 0.375 | 0.35 | – | – | – | 0.15 | – | – |
| Breathless lying flat | 0.08 | – | 0.175 | – | 0.3 | – | – | – | – | – | – | – | – | – |
| Leg swelling | 0.12 | – | 0.2 | – | 0.275 | 0.1 | – | – | – | – | – | – | – | – |
| Chest pain on breathing | 0.10 | – | – | 0.125 | – | 0.15 | – | – | – | – | – | 0.05 | 0.175 | – |
| Sudden chest pain | 0.06 | – | – | – | – | – | – | – | – | – | – | – | – | 0.375 |
| Coughing up blood | 0.04 | – | – | – | – | – | – | – | – | 0.125 | 0.025 | – | 0.025 | – |
| Weight loss | 0.10 | – | – | – | – | 0.05 | 0.075 | – | – | 0.2 | 0.04 | – | – | – |
| Night sweats | 0.10 | – | – | – | – | – | – | – | – | 0.075 | – | – | 0.075 | – |
| Wheezing | 0.16 | – | – | – | – | – | 0.225 | – | – | – | – | – | – | – |
| Smoking history | 0.50 | – | – | – | – | – | 0.4 | – | – | 0.35 | 0.25 | – | – | 0.225 |
| Asbestos exposure | 0.06 | – | – | – | – | – | – | 0.05 | – | – | – | 0.175 | – | – |
| Recent surgery / bed rest | 0.16 | 0.225 | – | – | – | – | – | – | – | – | – | – | – | – |
| Chest injury | 0.06 | – | – | – | – | – | – | – | – | – | – | – | – | 0.1 |
