# Follow-Up (Reproduce): Held-Out Test Evaluation

59 patients, 41 aneurysms, 1902 candidates. Follow-up analysis run AFTER the main results were frozen. Features removed: none.

Stage 1: ensemble of five fold U-Nets. Stage 2: SVM and Random Forest fitted on the pooled development candidates only, using the 11 features LASSO selected on development data. Decision thresholds were computed on development scores at fixed true-positive retention levels and applied unchanged. No component was tuned on this set.

Time saved assumes 6.0 s of review per candidate — an assumption, not a measurement.

## Primary result

| System                                 |   Sensitivity (%) |   FP rejected (%) |   Precision (%) |     F1 |   FP/scan |   Scan specificity (%) |   Time saved (s/scan) |
|:---------------------------------------|------------------:|------------------:|----------------:|-------:|----------:|-----------------------:|----------------------:|
| Baseline (3D U-Net ensemble)           |             97.56 |              0    |            2.1  | 0.0412 |     31.56 |                      0 |                   0   |
| Volume threshold (Ma 2020)             |             97.56 |             12.41 |            2.39 | 0.0467 |     27.64 |                      0 |                  23.5 |
| Hybrid-SVM — primary (95% TP retained) |             90.24 |             76.15 |            7.69 | 0.1418 |      7.53 |                      0 |                 144.5 |
| Hybrid-RF — primary (95% TP retained)  |             92.68 |             73.36 |            7.12 | 0.1322 |      8.41 |                      0 |                 139.1 |

## All locked operating points

| System                                       |   Sensitivity (%) |   FP rejected (%) |   Precision (%) |     F1 |   FP/scan |   Scan specificity (%) |   Time saved (s/scan) |
|:---------------------------------------------|------------------:|------------------:|----------------:|-------:|----------:|-----------------------:|----------------------:|
| Hybrid-SVM — conservative (100% TP retained) |             95.12 |             44.95 |            3.67 | 0.0706 |     17.37 |                      0 |                  85.2 |
| Hybrid-SVM — primary (95% TP retained)       |             90.24 |             76.15 |            7.69 | 0.1418 |      7.53 |                      0 |                 144.5 |
| Hybrid-SVM — aggressive (90% TP retained)    |             87.8  |             80.02 |            8.82 | 0.1604 |      6.31 |                      0 |                 151.9 |
| Hybrid-RF — conservative (100% TP retained)  |             97.56 |              0    |            2.1  | 0.0412 |     31.56 |                      0 |                   0   |
| Hybrid-RF — primary (95% TP retained)        |             92.68 |             73.36 |            7.12 | 0.1322 |      8.41 |                      0 |                 139.1 |
| Hybrid-RF — aggressive (90% TP retained)     |             92.68 |             82.49 |           10.44 | 0.1877 |      5.53 |                      0 |                 156.4 |

## TP retention achieved on test

- Hybrid-SVM — conservative (100% TP retained): 97.5%
- Hybrid-SVM — primary (95% TP retained): 92.5%
- Hybrid-SVM — aggressive (90% TP retained): 90.0%
- Hybrid-RF — conservative (100% TP retained): 100.0%
- Hybrid-RF — primary (95% TP retained): 95.0%
- Hybrid-RF — aggressive (90% TP retained): 95.0%

Retention on test differs from the development target because the thresholds were frozen on development data. This difference is the generalisation gap and is reported rather than corrected.

Features used: location_prior, gldm_DependenceVariance, shape_Flatness, unet_mean_prob, shape_Sphericity, glcm_MCC, glszm_LargeAreaEmphasis, gldm_LargeDependenceEmphasis, glszm_LowGrayLevelZoneEmphasis, firstorder_Kurtosis, glcm_JointEnergy
