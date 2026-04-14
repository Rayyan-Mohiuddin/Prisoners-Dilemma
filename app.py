# app.py
import os
from flask import Flask, request, jsonify, abort
from models import db, Tournament
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///./axelrod.db")
ADMIN_API_KEY = os.environ.get("ADMIN_API_KEY", "CHANGE_ME_IN_PROD")

def create_app():
    app = Flask(__name__)
    app.config['SQLALCHEMY_DATABASE_URI'] = DATABASE_URL
    app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
    db.init_app(app)

    @app.route("/api/health")
    def health():
        return jsonify({"status":"ok"})

    @app.route("/api/tournaments", methods=["POST"])
    def create_tournament():
        # optional API key protection for writes
        api_key = request.headers.get("X-API-KEY") or request.args.get("api_key")
        if api_key != ADMIN_API_KEY:
            return jsonify({"error": "unauthorized"}), 401

        payload = request.get_json(force=True, silent=True)
        if not payload:
            return jsonify({"error":"invalid JSON payload"}), 400

        # Expected payload shape: { name, rounds, noise, meta?, results: {...} }
        results = payload.get("results")
        if not results:
            return jsonify({"error":"missing results field"}), 400

        t = Tournament(
            name=payload.get("name"),
            rounds=payload.get("rounds"),
            noise=payload.get("noise"),
            meta=payload.get("meta"),
            results=results
        )
        db.session.add(t)
        db.session.commit()
        return jsonify(t.to_dict()), 201

    @app.route("/api/tournaments/recent", methods=["GET"])
    def recent_tournaments():
        try:
            limit = int(request.args.get("limit", 20))
        except:
            limit = 20
        # newest first
        rows = Tournament.query.order_by(Tournament.created_at.desc()).limit(limit).all()
        return jsonify([r.to_dict() for r in rows])

    @app.route("/api/tournaments/<tid>", methods=["GET"])
    def get_tournament(tid):
        t = Tournament.query.get(tid)
        if not t:
            return jsonify({"error":"not found"}), 404
        return jsonify(t.to_dict())

    # optional: delete (admin only)
    @app.route("/api/tournaments/<tid>", methods=["DELETE"])
    def delete_tournament(tid):
        api_key = request.headers.get("X-API-KEY") or request.args.get("api_key")
        if api_key != ADMIN_API_KEY:
            return jsonify({"error": "unauthorized"}), 401
        t = Tournament.query.get(tid)
        if not t:
            return jsonify({"error":"not found"}), 404
        db.session.delete(t)
        db.session.commit()
        return jsonify({"ok": True})

    return app

if __name__ == "__main__":
    app = create_app()
    # create DB if needed
    with app.app_context():
        db.create_all()
    app.run(port=5000, debug=True)
