# Test-set results (Stage 4)

Held-out Kaggle test split: 4572 images, 1623 patients. No model was trained or selected on these images. Symptoms are SIMULATED from the true labels (see `docs/symptom_table.md`), so the size of the symptom gain depends on that model; it shows the fusion method works, not clinical accuracy on real patients. 95% confidence intervals use a patient-level bootstrap (500 resamples).

## Main comparison

| Condition | Macro AUROC (95% CI) | Top-1 hit | Top-3 hit |
|---|---|---|---|
| X-ray only | 0.757 (0.748-0.765) | 33.8% | 63.3% |
| **X-ray + symptoms (the system)** | 0.790 (0.782-0.798) | 38.2% | 66.6% |
| X-ray + shuffled symptoms (control) | 0.716 (0.706-0.725) | 29.1% | 56.8% |
| Symptoms only | 0.670 (0.662-0.679) | 23.1% | 49.2% |
| X-ray + symptoms from a perturbed (+/-30%) table | 0.790 (0.782-0.798) | 38.3% | 66.6% |

Gain from symptoms: **+0.033** macro AUROC (95% CI +0.027 to +0.038).

Top-1 hit: the system's highest-ranked disease is one of the image's true labels. Top-3 hit: at least one true label is in its top three.

## Per-disease AUROC

| Disease | X-ray only | X-ray + symptoms | Gain |
|---|---|---|---|
| Pneumonia | 0.685 | 0.791 | +0.106 |
| Pneumothorax | 0.782 | 0.839 | +0.057 |
| Mass | 0.720 | 0.767 | +0.047 |
| Consolidation | 0.706 | 0.751 | +0.045 |
| Pleural Thickening | 0.709 | 0.741 | +0.031 |
| Fibrosis | 0.799 | 0.830 | +0.030 |
| Emphysema | 0.899 | 0.922 | +0.023 |
| Effusion | 0.737 | 0.759 | +0.023 |
| Infiltration | 0.664 | 0.681 | +0.016 |
| Cardiomegaly | 0.864 | 0.878 | +0.014 |
| Atelectasis | 0.710 | 0.723 | +0.014 |
| Edema | 0.869 | 0.881 | +0.012 |
| Nodule | 0.700 | 0.705 | +0.005 |

## Missing symptom answers

| Unknown answers | Macro AUROC |
|---|---|
| 0% | 0.798 |
| 15% | 0.790 |
| 30% | 0.782 |
| 50% | 0.772 |
| 75% | 0.761 |
| 100% | 0.752 |

## Figures

![](figures/auroc_by_condition.png)

![](figures/auroc_per_disease.png)

![](figures/missing_symptoms_curve.png)
