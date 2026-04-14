# schema_init.py
from app import create_app
from models import db, Strategy
import builtins_seed

app = create_app()
with app.app_context():
    db.create_all()
    # seed builtins only if strategies table empty
    if Strategy.query.count() == 0:
        for s in builtins_seed.BUILTINS:
            st = Strategy(
                id=s['id'],
                name=s['name'],
                description=s.get('description'),
                code=s.get('code') or '',
                lang=s.get('lang','js'),
                is_builtin=True
            )
            db.session.add(st)
        db.session.commit()
        print("Seeded built-in strategies.")
    else:
        print("Strategies table already has rows.")
