# Follow-Up (Reproduce): External Validation — Brisbane Cohort

50 patients, 83 aneurysms, 1078 candidates. Follow-up analysis run AFTER the main results were frozen. Features removed: none.

Stage 1: ensemble of five fold U-Nets. Stage 2: SVM and Random Forest fitted on the pooled development candidates only, using the 11 features LASSO selected on development data. Decision thresholds were computed on development scores at fixed true-positive retention levels and applied unchanged. No component was tuned on this set.

Time saved assumes 6.0 s of review per candidate — an assumption, not a measurement.

## Primary result

| System                                 |   Sensitivity (%) |   FP rejected (%) |   Precision (%) |     F1 |   FP/scan |   Scan specificity (%) |   Time saved (s/scan) |
|:---------------------------------------|------------------:|------------------:|----------------:|-------:|----------:|-----------------------:|----------------------:|
| Baseline (3D U-Net ensemble)           |             63.86 |              0    |            4.93 | 0.0915 |     20.46 |                    nan |                   0   |
| Volume threshold (Ma 2020)             |             63.86 |             11.44 |            5.53 | 0.1017 |     18.12 |                    nan |                  14   |
| Hybrid-SVM — primary (95% TP retained) |             50.6  |             75.66 |           14.43 | 0.2246 |      4.98 |                    nan |                  94.3 |
| Hybrid-RF — primary (95% TP retained)  |             55.42 |             71.26 |           13.53 | 0.2175 |      5.88 |                    nan |                  88.3 |

## All locked operating points

| System                                       |   Sensitivity (%) |   FP rejected (%) |   Precision (%) |     F1 |   FP/scan |   Scan specificity (%) |   Time saved (s/scan) |
|:---------------------------------------------|------------------:|------------------:|----------------:|-------:|----------:|-----------------------:|----------------------:|
| Hybrid-SVM — conservative (100% TP retained) |             56.63 |             47.02 |            7.98 | 0.1399 |     10.84 |                    nan |                  58.4 |
| Hybrid-SVM — primary (95% TP retained)       |             50.6  |             75.66 |           14.43 | 0.2246 |      4.98 |                    nan |                  94.3 |
| Hybrid-SVM — aggressive (90% TP retained)    |             48.19 |             79.28 |           15.87 | 0.2388 |      4.24 |                    nan |                  99   |
| Hybrid-RF — conservative (100% TP retained)  |             63.86 |              0    |            4.93 | 0.0915 |     20.46 |                    nan |                   0   |
| Hybrid-RF — primary (95% TP retained)        |             55.42 |             71.26 |           13.53 | 0.2175 |      5.88 |                    nan |                  88.3 |
| Hybrid-RF — aggressive (90% TP retained)     |             45.78 |             80.65 |           16.1  | 0.2382 |      3.96 |                    nan |                 100.8 |

## TP retention achieved on test

- Hybrid-SVM — conservative (100% TP retained): 89.1%
- Hybrid-SVM — primary (95% TP retained): 78.2%
- Hybrid-SVM — aggressive (90% TP retained): 74.5%
- Hybrid-RF — conservative (100% TP retained): 100.0%
- Hybrid-RF — primary (95% TP retained): 87.3%
- Hybrid-RF — aggressive (90% TP retained): 72.7%

Retention on test differs from the development target because the thresholds were frozen on development data. This difference is the generalisation gap and is reported rather than corrected.

Features used: location_prior, gldm_DependenceVariance, shape_Flatness, unet_mean_prob, shape_Sphericity, glcm_MCC, glszm_LargeAreaEmphasis, gldm_LargeDependenceEmphasis, glszm_LowGrayLevelZoneEmphasis, firstorder_Kurtosis, glcm_JointEnergy
