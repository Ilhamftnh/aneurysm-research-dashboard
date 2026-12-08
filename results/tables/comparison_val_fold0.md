# System comparison — val split, fold 0

48 scans, 30 aneurysms, 19 Stage 1 true positives.

Stage 2 operating point: retain >= 90% of Stage 1 true positives, then remove as many false positives as possible. Classifier scores are out-of-fold under patient-grouped cross-validation.

Time saved assumes 6.0 s of radiologist review per candidate — an assumption, not a measurement.

| System                             |   Sensitivity (%) |   FP rejected (%) |   Precision (%) |     F1 |   FP/scan |   Scan specificity (%) |   Time saved (s/scan) |
|:-----------------------------------|------------------:|------------------:|----------------:|-------:|----------:|-----------------------:|----------------------:|
| Baseline (3D U-Net)                |             63.33 |              0.16 |            0.99 | 0.0194 |     39.71 |                      0 |                   0   |
| Volume threshold (Ma 2020, 11 vox) |             60    |             16.76 |            1.12 | 0.022  |     33.1  |                      0 |                  39.8 |
| Hybrid-SVM                         |             60    |             51.91 |            1.92 | 0.0373 |     19.12 |                      0 |                 123.6 |
| Hybrid-RF                          |             60    |             28.97 |            1.31 | 0.0256 |     28.25 |                      0 |                  68.9 |

Selected features: gldm_DependenceVariance, gldm_LargeDependenceEmphasis, glrlm_ShortRunHighGrayLevelEmphasis

## Operating curves

FP/scan achievable at each true-positive retention level. A single operating point can hide the real trade-off.

### Hybrid-SVM — operating curve

|   TP retained (%) |   FP/scan |   candidates kept |
|------------------:|----------:|------------------:|
|             100   |     25.31 |              1234 |
|             100   |     25.31 |              1234 |
|              94.7 |     19.12 |               936 |
|              84.2 |     10.83 |               536 |
|              73.7 |      5.44 |               275 |

### Hybrid-RF — operating curve

|   TP retained (%) |   FP/scan |   candidates kept |
|------------------:|----------:|------------------:|
|             100   |     36.23 |              1758 |
|             100   |     36.23 |              1758 |
|              94.7 |     28.25 |              1374 |
|              84.2 |      4    |               208 |
|              73.7 |      2.67 |               142 |
