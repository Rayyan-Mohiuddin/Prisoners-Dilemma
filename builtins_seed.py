# builtins_seed.py
BUILTINS = [
    {"id": "AllC", "name": "All Cooperate (ALLC)", "description": "Always cooperate", "lang": "js", "code": "", "is_builtin": True},
    {"id": "AllD", "name": "All Defect (ALLD)", "description": "Always defect", "lang": "js", "code": "", "is_builtin": True},
    {"id": "TFT", "name": "Tit For Tat (TFT)", "description": "Start C then mimic opponent", "lang": "js", "code": "", "is_builtin": True},
    {"id": "TF2T", "name": "Tit For Two Tats (TF2T)", "description": "Defect only after two consecutive opponent defections", "lang": "js", "code": "", "is_builtin": True},
    {"id": "GRIM", "name": "Grim Trigger", "description": "Cooperate until opponent defects once, then always defect", "lang": "js", "code": "", "is_builtin": True},
    {"id": "PAVLOV", "name": "Pavlov", "description": "Win-stay, lose-shift", "lang": "js", "code": "", "is_builtin": True},
    # ... extend with other canonical strategy metadata ...
]
