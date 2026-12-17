# Test-set results (Stage 4)

Held-out Kaggle test split: 4572 images, 1623 patients. No model was trained or selected on these images. Symptoms are SIMULATED from the true labels (see `docs/symptom_table.md`), so the size of the symptom gain depends on that model; it shows the fusion method works, not clinical accuracy on real patients. 95% confidence intervals use a patient-level bootstrap (500 resamples).

## Main comparison

| Condition | Macro AUROC (95% CI) | Top-1 hit | Top-3 hit |
|---|---|---|---|
| X-ray only | 0.741 (0.731-0.749) | 31.2% | 60.4% |
| **X-ray + symptoms (the system)** | 0.779 (0.770-0.787) | 36.4% | 65.3% |
| X-ray + shuffled symptoms (control) | 0.700 (0.690-0.708) | 26.4% | 54.6% |
| Symptoms only | 0.670 (0.662-0.679) | 23.1% | 49.2% |
| X-ray + symptoms from a perturbed (+/-30%) table | 0.779 (0.771-0.787) | 36.4% | 65.2% |

Gain from symptoms: **+0.038** macro AUROC (95% CI +0.032 to +0.044).

Top-1 hit: the system's highest-ranked disease is one of the image's true labels. Top-3 hit: at least one true label is in its top three.

## Per-disease AUROC

| Disease | X-ray only | X-ray + symptoms | Gain |
|---|---|---|---|
| Pneumonia | 0.672 | 0.786 | +0.115 |
| Pneumothorax | 0.756 | 0.823 | +0.066 |
| Mass | 0.702 | 0.757 | +0.055 |
| Consolidation | 0.696 | 0.746 | +0.050 |
| Fibrosis | 0.772 | 0.815 | +0.043 |
| Pleural Thickening | 0.695 | 0.734 | +0.039 |
| Emphysema | 0.858 | 0.892 | +0.034 |
| Effusion | 0.729 | 0.753 | +0.024 |
| Infiltration | 0.648 | 0.671 | +0.023 |
| Edema | 0.860 | 0.875 | +0.015 |
| Cardiomegaly | 0.855 | 0.867 | +0.012 |
| Atelectasis | 0.696 | 0.707 | +0.011 |
| Nodule | 0.690 | 0.696 | +0.005 |

## Missing symptom answers

| Unknown answers | Macro AUROC |
|---|---|
| 0% | 0.788 |
| 15% | 0.779 |
| 30% | 0.770 |
| 50% | 0.760 |
| 75% | 0.747 |
| 100% | 0.737 |

## Figures

![](figures/auroc_by_condition.png)

![](figures/auroc_per_disease.png)

![](figures/missing_symptoms_curve.png)
