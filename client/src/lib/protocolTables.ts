// AUTO-GENERATED from recomposition-spec-v2.1 + Complete Protocol v3.5.
// Full reference tables: §3.1 phase deficits + both outcome-forecast scenarios
// (v1 realistic, v2 novice-favourable), each with all 18 phases. The tdeeCols/
// tdeeRows grid is retained ONLY as the internal day-0 fallback approximation of
// the §5 component model — v3.5 removed the printed lookup table from the PDF.
// Deficits and forecast math are unchanged from v3.3 (spec JSON still v2.1).
// Do not hand-edit; regenerate from the spec JSON.

export const PROTOCOL_TABLES = {
  "tdeeCols": [
    {
      "weeks": "Maintenance / build",
      "at": 0
    },
    {
      "weeks": "1\u20134 wk in deficit",
      "at": 3
    },
    {
      "weeks": "5\u20139 wk in deficit",
      "at": 6
    },
    {
      "weeks": "10\u201315 wk in deficit",
      "at": 9
    },
    {
      "weeks": "16+ wk uninterrupted",
      "at": 12
    }
  ],
  "tdeeRows": [
    {
      "wt": 205,
      "vals": [
        3180,
        3110,
        3040,
        2970,
        2895
      ]
    },
    {
      "wt": 200,
      "vals": [
        3135,
        3060,
        2990,
        2920,
        2850
      ]
    },
    {
      "wt": 195,
      "vals": [
        3085,
        3015,
        2945,
        2875,
        2805
      ]
    },
    {
      "wt": 190,
      "vals": [
        3035,
        2965,
        2895,
        2825,
        2760
      ]
    },
    {
      "wt": 185,
      "vals": [
        2985,
        2915,
        2850,
        2780,
        2710
      ]
    },
    {
      "wt": 180,
      "vals": [
        2935,
        2865,
        2800,
        2735,
        2665
      ]
    },
    {
      "wt": 175,
      "vals": [
        2885,
        2820,
        2750,
        2685,
        2620
      ]
    },
    {
      "wt": 170,
      "vals": [
        2835,
        2770,
        2705,
        2640,
        2575
      ]
    },
    {
      "wt": 165,
      "vals": [
        2785,
        2720,
        2655,
        2590,
        2525
      ]
    }
  ],
  "deficits": [
    {
      "phase": "M0 discovery",
      "type": "maintenance",
      "deficit": 0
    },
    {
      "phase": "Cut A",
      "type": "cut",
      "deficit": 650
    },
    {
      "phase": "Gate 1 / 2 / diet break",
      "type": "maintenance",
      "deficit": 0
    },
    {
      "phase": "Cut B",
      "type": "cut",
      "deficit": 575
    },
    {
      "phase": "Cut C",
      "type": "cut",
      "deficit": 500
    },
    {
      "phase": "Cut D \u2192 10%",
      "type": "deep cut",
      "deficit": 425
    },
    {
      "phase": "Reverse diet",
      "type": "maintenance",
      "deficit": 0
    },
    {
      "phase": "Builds 1 / 2",
      "type": "build",
      "deficit": -200
    },
    {
      "phase": "Build 3",
      "type": "build",
      "deficit": -170
    },
    {
      "phase": "Mini-cuts 1 / 2 / 3",
      "type": "cut",
      "deficit": 435
    },
    {
      "phase": "Cycle gates C1 / C2 / C3",
      "type": "maintenance",
      "deficit": 0
    }
  ],
  "versions": [
    {
      "id": "v1",
      "label": "Realistic (default)",
      "endpoint": {
        "lb": 178.8,
        "bf": 10.0,
        "ffm": 161.0,
        "ffmi": 20.66,
        "weeks": 154
      },
      "phases": [
        {
          "id": 1,
          "name": "M0 discovery",
          "type": "maintenance",
          "weeks": 4,
          "startWeek": 1,
          "endWeek": 4,
          "startLb": 205.0,
          "endLb": 205.0,
          "deficit": 0,
          "tdee": 3040,
          "intake": 3040,
          "at": 6.0,
          "rate": 0.0,
          "endBf": 24.0,
          "endFfm": 155.8,
          "ffmi": 20.0
        },
        {
          "id": 2,
          "name": "Cut A",
          "type": "cut",
          "weeks": 11,
          "startWeek": 5,
          "endWeek": 15,
          "startLb": 205.0,
          "endLb": 189.7,
          "deficit": 650,
          "tdee": 2895,
          "intake": 2245,
          "at": 6.0,
          "rate": -1.35,
          "endBf": 19.0,
          "endFfm": 153.7,
          "ffmi": 19.73
        },
        {
          "id": 3,
          "name": "Gate 1",
          "type": "maintenance",
          "weeks": 2,
          "startWeek": 16,
          "endWeek": 17,
          "startLb": 189.7,
          "endLb": 189.7,
          "deficit": 0,
          "tdee": 2855,
          "intake": 2855,
          "at": 7.5,
          "rate": 0.0,
          "endBf": 19.0,
          "endFfm": 153.7,
          "ffmi": 19.73
        },
        {
          "id": 4,
          "name": "Cut B",
          "type": "cut",
          "weeks": 9,
          "startWeek": 18,
          "endWeek": 26,
          "startLb": 189.7,
          "endLb": 178.7,
          "deficit": 575,
          "tdee": 2720,
          "intake": 2145,
          "at": 8.5,
          "rate": -1.21,
          "endBf": 15.0,
          "endFfm": 151.9,
          "ffmi": 19.5
        },
        {
          "id": 5,
          "name": "Gate 2",
          "type": "maintenance",
          "weeks": 3,
          "startWeek": 27,
          "endWeek": 29,
          "startLb": 178.7,
          "endLb": 178.7,
          "deficit": 0,
          "tdee": 2725,
          "intake": 2725,
          "at": 8.8,
          "rate": 0.0,
          "endBf": 15.0,
          "endFfm": 151.9,
          "ffmi": 19.5
        },
        {
          "id": 6,
          "name": "Cut C",
          "type": "cut",
          "weeks": 6,
          "startWeek": 30,
          "endWeek": 35,
          "startLb": 178.7,
          "endLb": 172.3,
          "deficit": 500,
          "tdee": 2655,
          "intake": 2155,
          "at": 8.1,
          "rate": -1.05,
          "endBf": 12.5,
          "endFfm": 150.7,
          "ffmi": 19.35
        },
        {
          "id": 7,
          "name": "Diet break",
          "type": "maintenance",
          "weeks": 2,
          "startWeek": 36,
          "endWeek": 37,
          "startLb": 172.3,
          "endLb": 172.3,
          "deficit": 0,
          "tdee": 2675,
          "intake": 2675,
          "at": 8.3,
          "rate": 0.0,
          "endBf": 12.5,
          "endFfm": 150.7,
          "ffmi": 19.35
        },
        {
          "id": 8,
          "name": "Cut D -> 10%",
          "type": "deep_cut",
          "weeks": 7,
          "startWeek": 38,
          "endWeek": 44,
          "startLb": 172.3,
          "endLb": 166.1,
          "deficit": 425,
          "tdee": 2590,
          "intake": 2165,
          "at": 8.7,
          "rate": -0.9,
          "endBf": 10.0,
          "endFfm": 149.5,
          "ffmi": 19.2
        },
        {
          "id": 9,
          "name": "Reverse diet",
          "type": "maintenance",
          "weeks": 4,
          "startWeek": 45,
          "endWeek": 48,
          "startLb": 166.1,
          "endLb": 168.1,
          "deficit": 0,
          "tdee": 2640,
          "intake": 2640,
          "at": 7.6,
          "rate": 0.5,
          "endBf": 9.9,
          "endFfm": 151.5,
          "ffmi": 19.45
        },
        {
          "id": 10,
          "name": "Build 1",
          "type": "build",
          "weeks": 26,
          "startWeek": 49,
          "endWeek": 74,
          "startLb": 168.1,
          "endLb": 180.0,
          "deficit": -200,
          "tdee": 2900,
          "intake": 3100,
          "at": 0,
          "rate": 0.46,
          "endBf": 12.9,
          "endFfm": 156.7,
          "ffmi": 20.12
        },
        {
          "id": 11,
          "name": "Mini-cut 1",
          "type": "cut",
          "weeks": 8,
          "startWeek": 75,
          "endWeek": 82,
          "startLb": 180.0,
          "endLb": 172.8,
          "deficit": 435,
          "tdee": 2800,
          "intake": 2365,
          "at": 2.2,
          "rate": -0.91,
          "endBf": 10.0,
          "endFfm": 155.5,
          "ffmi": 19.97
        },
        {
          "id": 12,
          "name": "Gate C1",
          "type": "maintenance",
          "weeks": 2,
          "startWeek": 83,
          "endWeek": 84,
          "startLb": 172.8,
          "endLb": 172.8,
          "deficit": 0,
          "tdee": 2800,
          "intake": 2800,
          "at": 2.9,
          "rate": 0.0,
          "endBf": 10.0,
          "endFfm": 155.5,
          "ffmi": 19.97
        },
        {
          "id": 13,
          "name": "Build 2",
          "type": "build",
          "weeks": 24,
          "startWeek": 85,
          "endWeek": 108,
          "startLb": 172.8,
          "endLb": 183.8,
          "deficit": -200,
          "tdee": 2940,
          "intake": 3140,
          "at": 0,
          "rate": 0.45,
          "endBf": 13.0,
          "endFfm": 159.9,
          "ffmi": 20.53
        },
        {
          "id": 14,
          "name": "Mini-cut 2",
          "type": "cut",
          "weeks": 8,
          "startWeek": 109,
          "endWeek": 116,
          "startLb": 183.8,
          "endLb": 176.3,
          "deficit": 435,
          "tdee": 2835,
          "intake": 2400,
          "at": 2.2,
          "rate": -0.91,
          "endBf": 10.0,
          "endFfm": 158.6,
          "ffmi": 20.37
        },
        {
          "id": 15,
          "name": "Gate C2",
          "type": "maintenance",
          "weeks": 2,
          "startWeek": 117,
          "endWeek": 118,
          "startLb": 176.3,
          "endLb": 176.3,
          "deficit": 0,
          "tdee": 2835,
          "intake": 2835,
          "at": 2.9,
          "rate": 0.0,
          "endBf": 10.0,
          "endFfm": 158.6,
          "ffmi": 20.37
        },
        {
          "id": 16,
          "name": "Build 3",
          "type": "build",
          "weeks": 26,
          "startWeek": 119,
          "endWeek": 144,
          "startLb": 176.3,
          "endLb": 186.1,
          "deficit": -170,
          "tdee": 2965,
          "intake": 3135,
          "at": 0,
          "rate": 0.38,
          "endBf": 12.9,
          "endFfm": 162.2,
          "ffmi": 20.82
        },
        {
          "id": 17,
          "name": "Mini-cut 3",
          "type": "cut",
          "weeks": 8,
          "startWeek": 145,
          "endWeek": 152,
          "startLb": 186.1,
          "endLb": 178.8,
          "deficit": 435,
          "tdee": 2860,
          "intake": 2425,
          "at": 2.2,
          "rate": -0.91,
          "endBf": 10.0,
          "endFfm": 161.0,
          "ffmi": 20.66
        },
        {
          "id": 18,
          "name": "Gate C3",
          "type": "maintenance",
          "weeks": 2,
          "startWeek": 153,
          "endWeek": 154,
          "startLb": 178.8,
          "endLb": 178.8,
          "deficit": 0,
          "tdee": 2860,
          "intake": 2860,
          "at": 2.9,
          "rate": 0.0,
          "endBf": 10.0,
          "endFfm": 161.0,
          "ffmi": 20.66
        }
      ]
    },
    {
      "id": "v2",
      "label": "Novice-favourable",
      "endpoint": {
        "lb": 188.3,
        "bf": 10.0,
        "ffm": 169.4,
        "ffmi": 21.76,
        "weeks": 151
      },
      "phases": [
        {
          "id": 1,
          "name": "M0 discovery",
          "type": "maintenance",
          "weeks": 4,
          "startWeek": 1,
          "endWeek": 4,
          "startLb": 205.0,
          "endLb": 205.0,
          "deficit": 0,
          "tdee": 3040,
          "intake": 3040,
          "at": 6.0,
          "rate": 0.0,
          "endBf": 24.0,
          "endFfm": 155.8,
          "ffmi": 20.0
        },
        {
          "id": 2,
          "name": "Cut A",
          "type": "cut",
          "weeks": 10,
          "startWeek": 5,
          "endWeek": 14,
          "startLb": 205.0,
          "endLb": 192.7,
          "deficit": 650,
          "tdee": 2915,
          "intake": 2265,
          "at": 5.8,
          "rate": -1.29,
          "endBf": 19.0,
          "endFfm": 156.0,
          "ffmi": 20.04
        },
        {
          "id": 3,
          "name": "Gate 1",
          "type": "maintenance",
          "weeks": 2,
          "startWeek": 15,
          "endWeek": 16,
          "startLb": 192.7,
          "endLb": 192.7,
          "deficit": 0,
          "tdee": 2900,
          "intake": 2900,
          "at": 7.0,
          "rate": 0.0,
          "endBf": 19.0,
          "endFfm": 156.0,
          "ffmi": 20.04
        },
        {
          "id": 4,
          "name": "Cut B",
          "type": "cut",
          "weeks": 8,
          "startWeek": 17,
          "endWeek": 24,
          "startLb": 192.7,
          "endLb": 182.9,
          "deficit": 575,
          "tdee": 2770,
          "intake": 2195,
          "at": 7.7,
          "rate": -1.17,
          "endBf": 15.0,
          "endFfm": 155.5,
          "ffmi": 19.96
        },
        {
          "id": 5,
          "name": "Gate 2",
          "type": "maintenance",
          "weeks": 3,
          "startWeek": 25,
          "endWeek": 27,
          "startLb": 182.9,
          "endLb": 182.9,
          "deficit": 0,
          "tdee": 2790,
          "intake": 2790,
          "at": 7.6,
          "rate": 0.0,
          "endBf": 15.0,
          "endFfm": 155.5,
          "ffmi": 19.96
        },
        {
          "id": 6,
          "name": "Cut C",
          "type": "cut",
          "weeks": 6,
          "startWeek": 28,
          "endWeek": 33,
          "startLb": 182.9,
          "endLb": 176.9,
          "deficit": 500,
          "tdee": 2720,
          "intake": 2220,
          "at": 7.0,
          "rate": -1.03,
          "endBf": 12.5,
          "endFfm": 154.8,
          "ffmi": 19.88
        },
        {
          "id": 7,
          "name": "Diet break",
          "type": "maintenance",
          "weeks": 2,
          "startWeek": 34,
          "endWeek": 35,
          "startLb": 176.9,
          "endLb": 176.9,
          "deficit": 0,
          "tdee": 2745,
          "intake": 2745,
          "at": 7.2,
          "rate": 0.0,
          "endBf": 12.5,
          "endFfm": 154.8,
          "ffmi": 19.88
        },
        {
          "id": 8,
          "name": "Cut D -> 10%",
          "type": "deep_cut",
          "weeks": 7,
          "startWeek": 36,
          "endWeek": 42,
          "startLb": 176.9,
          "endLb": 171.0,
          "deficit": 425,
          "tdee": 2660,
          "intake": 2235,
          "at": 7.6,
          "rate": -0.89,
          "endBf": 10.0,
          "endFfm": 153.9,
          "ffmi": 19.76
        },
        {
          "id": 9,
          "name": "Reverse diet",
          "type": "maintenance",
          "weeks": 4,
          "startWeek": 43,
          "endWeek": 46,
          "startLb": 171.0,
          "endLb": 173.0,
          "deficit": 0,
          "tdee": 2710,
          "intake": 2710,
          "at": 6.6,
          "rate": 0.5,
          "endBf": 9.9,
          "endFfm": 155.9,
          "ffmi": 20.02
        },
        {
          "id": 10,
          "name": "Build 1",
          "type": "build",
          "weeks": 26,
          "startWeek": 47,
          "endWeek": 72,
          "startLb": 173.0,
          "endLb": 185.4,
          "deficit": -200,
          "tdee": 2950,
          "intake": 3150,
          "at": 0,
          "rate": 0.47,
          "endBf": 12.2,
          "endFfm": 162.7,
          "ffmi": 20.89
        },
        {
          "id": 11,
          "name": "Mini-cut 1",
          "type": "cut",
          "weeks": 6,
          "startWeek": 73,
          "endWeek": 78,
          "startLb": 185.4,
          "endLb": 179.7,
          "deficit": 435,
          "tdee": 2875,
          "intake": 2440,
          "at": 1.7,
          "rate": -0.91,
          "endBf": 10.0,
          "endFfm": 161.7,
          "ffmi": 20.77
        },
        {
          "id": 12,
          "name": "Gate C1",
          "type": "maintenance",
          "weeks": 2,
          "startWeek": 79,
          "endWeek": 80,
          "startLb": 179.7,
          "endLb": 179.7,
          "deficit": 0,
          "tdee": 2890,
          "intake": 2890,
          "at": 1.8,
          "rate": 0.0,
          "endBf": 10.0,
          "endFfm": 161.7,
          "ffmi": 20.77
        },
        {
          "id": 13,
          "name": "Build 2",
          "type": "build",
          "weeks": 26,
          "startWeek": 81,
          "endWeek": 106,
          "startLb": 179.7,
          "endLb": 191.8,
          "deficit": -200,
          "tdee": 3015,
          "intake": 3215,
          "at": 0,
          "rate": 0.46,
          "endBf": 12.6,
          "endFfm": 167.5,
          "ffmi": 21.51
        },
        {
          "id": 14,
          "name": "Mini-cut 2",
          "type": "cut",
          "weeks": 8,
          "startWeek": 107,
          "endWeek": 114,
          "startLb": 191.8,
          "endLb": 184.8,
          "deficit": 435,
          "tdee": 2920,
          "intake": 2485,
          "at": 2.2,
          "rate": -0.91,
          "endBf": 10.0,
          "endFfm": 166.4,
          "ffmi": 21.36
        },
        {
          "id": 15,
          "name": "Gate C2",
          "type": "maintenance",
          "weeks": 2,
          "startWeek": 115,
          "endWeek": 116,
          "startLb": 184.8,
          "endLb": 184.8,
          "deficit": 0,
          "tdee": 2915,
          "intake": 2915,
          "at": 2.9,
          "rate": 0.0,
          "endBf": 10.0,
          "endFfm": 166.4,
          "ffmi": 21.36
        },
        {
          "id": 16,
          "name": "Build 3",
          "type": "build",
          "weeks": 26,
          "startWeek": 117,
          "endWeek": 142,
          "startLb": 184.8,
          "endLb": 194.9,
          "deficit": -170,
          "tdee": 3050,
          "intake": 3220,
          "at": 0,
          "rate": 0.39,
          "endBf": 12.5,
          "endFfm": 170.6,
          "ffmi": 21.9
        },
        {
          "id": 17,
          "name": "Mini-cut 3",
          "type": "cut",
          "weeks": 7,
          "startWeek": 143,
          "endWeek": 149,
          "startLb": 194.9,
          "endLb": 188.3,
          "deficit": 435,
          "tdee": 2955,
          "intake": 2520,
          "at": 1.9,
          "rate": -0.91,
          "endBf": 10.0,
          "endFfm": 169.4,
          "ffmi": 21.76
        },
        {
          "id": 18,
          "name": "Gate C3",
          "type": "maintenance",
          "weeks": 2,
          "startWeek": 150,
          "endWeek": 151,
          "startLb": 188.3,
          "endLb": 188.3,
          "deficit": 0,
          "tdee": 2965,
          "intake": 2965,
          "at": 2.4,
          "rate": 0.0,
          "endBf": 10.0,
          "endFfm": 169.4,
          "ffmi": 21.76
        }
      ]
    }
  ]
} as const;
