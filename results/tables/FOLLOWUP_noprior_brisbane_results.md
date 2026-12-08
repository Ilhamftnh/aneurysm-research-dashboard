# Follow-Up (Noprior): External Validation — Brisbane Cohort

50 patients, 83 aneurysms, 1078 candidates. Follow-up analysis run AFTER the main results were frozen. Features removed: location_prior.

Stage 1: ensemble of five fold U-Nets. Stage 2: SVM and Random Forest fitted on the pooled development candidates only, using the 10 features LASSO selected on development data. Decision thresholds were computed on development scores at fixed true-positive retention levels and applied unchanged. No component was tuned on this set.

Time saved assumes 6.0 s of review per candidate — an assumption, not a measurement.

## Primary result

| System                                 |   Sensitivity (%) |   FP rejected (%) |   Precision (%) |     F1 |   FP/scan |   Scan specificity (%) |   Time saved (s/scan) |
|:---------------------------------------|------------------:|------------------:|----------------:|-------:|----------:|-----------------------:|----------------------:|
| Baseline (3D U-Net ensemble)           |             63.86 |              0    |            4.93 | 0.0915 |     20.46 |                    nan |                   0   |
| Volume threshold (Ma 2020)             |             63.86 |             11.44 |            5.53 | 0.1017 |     18.12 |                    nan |                  14   |
| Hybrid-SVM — primary (95% TP retained) |             56.63 |             52.2  |            8.77 | 0.1519 |      9.78 |                    nan |                  65   |
| Hybrid-RF — primary (95% TP retained)  |             59.04 |             61.78 |           11.14 | 0.1874 |      7.82 |                    nan |                  76.4 |

## All locked operating points

| System                                       |   Sensitivity (%) |   FP rejected (%) |   Precision (%) |     F1 |   FP/scan |   Scan specificity (%) |   Time saved (s/scan) |
|:---------------------------------------------|------------------:|------------------:|----------------:|-------:|----------:|-----------------------:|----------------------:|
| Hybrid-SVM — conservative (100% TP retained) |             63.86 |             10.65 |            5.48 | 0.101  |     18.28 |                    nan |                  13.1 |
| Hybrid-SVM — primary (95% TP retained)       |             56.63 |             52.2  |            8.77 | 0.1519 |      9.78 |                    nan |                  65   |
| Hybrid-SVM — aggressive (90% TP retained)    |             51.81 |             66.96 |           11.29 | 0.1853 |      6.76 |                    nan |                  83.6 |
| Hybrid-RF — conservative (100% TP retained)  |             63.86 |              0    |            4.93 | 0.0915 |     20.46 |                    nan |                   0   |
| Hybrid-RF — primary (95% TP retained)        |             59.04 |             61.78 |           11.14 | 0.1874 |      7.82 |                    nan |                  76.4 |
| Hybrid-RF — aggressive (90% TP retained)     |             51.81 |             71.36 |           12.8  | 0.2053 |      5.86 |                    nan |                  88.9 |

## TP retention achieved on test

- Hybrid-SVM — conservative (100% TP retained): 100.0%
- Hybrid-SVM — primary (95% TP retained): 85.5%
- Hybrid-SVM — aggressive (90% TP retained): 78.2%
- Hybrid-RF — conservative (100% TP retained): 100.0%
- Hybrid-RF — primary (95% TP retained): 90.9%
- Hybrid-RF — aggressive (90% TP retained): 80.0%

Retention on test differs from the development target because the thresholds were frozen on development data. This difference is the generalisation gap and is reported rather than corrected.

Features used: gldm_DependenceVariance, shape_Flatness, unet_mean_prob, shape_Sphericity, glcm_MCC, glszm_LargeAreaEmphasis, gldm_LargeDependenceEmphasis, glszm_LowGrayLevelZoneEmphasis, firstorder_Kurtosis, glcm_JointEnergy
