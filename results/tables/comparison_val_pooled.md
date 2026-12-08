# System comparison — val split, folds [0, 1, 2, 3, 4]

237 scans, 158 aneurysms, 120 Stage 1 true positives.

Stage 2 operating point: retain >= 90% of Stage 1 true positives, then remove as many false positives as possible. Classifier scores are out-of-fold under patient-grouped cross-validation.

Time saved assumes 6.0 s of radiologist review per candidate — an assumption, not a measurement.

| System                             |   Sensitivity (%) |   FP rejected (%) |   Precision (%) |     F1 |   FP/scan |   Scan specificity (%) |   Time saved (s/scan) |
|:-----------------------------------|------------------:|------------------:|----------------:|-------:|----------:|-----------------------:|----------------------:|
| Baseline (3D U-Net)                |             74.68 |              0.06 |            1.79 | 0.0349 |     27.36 |                   0    |                   0   |
| Volume threshold (Ma 2020, 11 vox) |             72.78 |             13.87 |            2.02 | 0.0392 |     23.58 |                   0    |                  22.8 |
| Hybrid-SVM                         |             68.35 |             80.55 |            7.88 | 0.1414 |      5.32 |                   0.93 |                 132.5 |
| Hybrid-RF                          |             67.09 |             84.97 |            9.81 | 0.1711 |      4.11 |                   0.93 |                 139.8 |
| Hybrid-GB                          |             68.35 |             85.36 |           10.21 | 0.1776 |      4.01 |                   2.8  |                 140.4 |

Selected features: location_prior, gldm_DependenceVariance, shape_Flatness, unet_mean_prob, shape_Sphericity, glcm_MCC, glszm_LargeAreaEmphasis, gldm_LargeDependenceEmphasis, glszm_LowGrayLevelZoneEmphasis, firstorder_Kurtosis, glcm_JointEnergy

## Operating curves

FP/scan achievable at each true-positive retention level. A single operating point can hide the real trade-off.

### Hybrid-SVM — operating curve

|   TP retained (%) |   FP/scan |   candidates kept |
|------------------:|----------:|------------------:|
|               100 |     13.77 |              3383 |
|                95 |      5.89 |              1510 |
|                90 |      5.32 |              1370 |
|                80 |      2.41 |               667 |
|                70 |      1.28 |               387 |

### Hybrid-RF — operating curve

|   TP retained (%) |   FP/scan |   candidates kept |
|------------------:|----------:|------------------:|
|               100 |     26.15 |              6317 |
|                95 |      5.85 |              1501 |
|                90 |      4.11 |              1082 |
|                80 |      2.29 |               639 |
|                70 |      1.41 |               417 |

### Hybrid-GB — operating curve

|   TP retained (%) |   FP/scan |   candidates kept |
|------------------:|----------:|------------------:|
|               100 |     15.77 |              3858 |
|                95 |      5.53 |              1425 |
|                90 |      4    |              1057 |
|                80 |      2.82 |               764 |
|                70 |      1.65 |               476 |
