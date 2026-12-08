# Follow-Up (Noprior): Held-Out Test Evaluation

59 patients, 41 aneurysms, 1902 candidates. Follow-up analysis run AFTER the main results were frozen. Features removed: location_prior.

Stage 1: ensemble of five fold U-Nets. Stage 2: SVM and Random Forest fitted on the pooled development candidates only, using the 10 features LASSO selected on development data. Decision thresholds were computed on development scores at fixed true-positive retention levels and applied unchanged. No component was tuned on this set.

Time saved assumes 6.0 s of review per candidate — an assumption, not a measurement.

## Primary result

| System                                 |   Sensitivity (%) |   FP rejected (%) |   Precision (%) |     F1 |   FP/scan |   Scan specificity (%) |   Time saved (s/scan) |
|:---------------------------------------|------------------:|------------------:|----------------:|-------:|----------:|-----------------------:|----------------------:|
| Baseline (3D U-Net ensemble)           |             97.56 |              0    |            2.1  | 0.0412 |     31.56 |                      0 |                   0   |
| Volume threshold (Ma 2020)             |             97.56 |             12.41 |            2.39 | 0.0467 |     27.64 |                      0 |                  23.5 |
| Hybrid-SVM — primary (95% TP retained) |             90.24 |             50.21 |            3.84 | 0.0736 |     15.71 |                      0 |                  95.4 |
| Hybrid-RF — primary (95% TP retained)  |             92.68 |             63.75 |            5.33 | 0.1008 |     11.44 |                      0 |                 120.9 |

## All locked operating points

| System                                       |   Sensitivity (%) |   FP rejected (%) |   Precision (%) |     F1 |   FP/scan |   Scan specificity (%) |   Time saved (s/scan) |
|:---------------------------------------------|------------------:|------------------:|----------------:|-------:|----------:|-----------------------:|----------------------:|
| Hybrid-SVM — conservative (100% TP retained) |             97.56 |             10.26 |            2.34 | 0.0457 |     28.32 |                      0 |                  19.4 |
| Hybrid-SVM — primary (95% TP retained)       |             90.24 |             50.21 |            3.84 | 0.0736 |     15.71 |                      0 |                  95.4 |
| Hybrid-SVM — aggressive (90% TP retained)    |             87.8  |             67.62 |            5.63 | 0.1059 |     10.22 |                      0 |                 128.4 |
| Hybrid-RF — conservative (100% TP retained)  |             97.56 |              0    |            2.1  | 0.0412 |     31.56 |                      0 |                   0   |
| Hybrid-RF — primary (95% TP retained)        |             92.68 |             63.75 |            5.33 | 0.1008 |     11.44 |                      0 |                 120.9 |
| Hybrid-RF — aggressive (90% TP retained)     |             82.93 |             73.79 |            6.51 | 0.1208 |      8.27 |                      0 |                 140.3 |

## TP retention achieved on test

- Hybrid-SVM — conservative (100% TP retained): 100.0%
- Hybrid-SVM — primary (95% TP retained): 92.5%
- Hybrid-SVM — aggressive (90% TP retained): 90.0%
- Hybrid-RF — conservative (100% TP retained): 100.0%
- Hybrid-RF — primary (95% TP retained): 95.0%
- Hybrid-RF — aggressive (90% TP retained): 85.0%

Retention on test differs from the development target because the thresholds were frozen on development data. This difference is the generalisation gap and is reported rather than corrected.

Features used: gldm_DependenceVariance, shape_Flatness, unet_mean_prob, shape_Sphericity, glcm_MCC, glszm_LargeAreaEmphasis, gldm_LargeDependenceEmphasis, glszm_LowGrayLevelZoneEmphasis, firstorder_Kurtosis, glcm_JointEnergy
