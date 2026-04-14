Axelrod Strategy Laboratory — Interactive Prisoner’s Dilemma Simulator
Video Demo: https://youtu.be/uvh4HwAHr1Y
Description:

This project is an interactive, browser-based simulation platform for exploring strategies in the Iterated Prisoner’s Dilemma (IPD). It is inspired by the Axelrod tournaments that helped reveal why cooperation can emerge in competitive environments. The platform allows users to play against built-in strategies, write and test their own custom strategies, run full tournaments, visualize match data in charts, and store or edit strategies using a backend API or localStorage fallback.

My project consists of a frontend (HTML/CSS/JS) and a backend (Flask + SQLite) and is designed to be fully modular, extensible, and accessible directly from the browser. The goal was to create a hands-on environment where users can experiment with strategic behavior, reinforcement patterns, retaliation logic, and cooperation dynamics, all in a visual and interactive way.

Project Overview

The Iterated Prisoner’s Dilemma is a classic game theory scenario where two players simultaneously choose to either Cooperate (C) or Defect (D). Payoffs reward mutual cooperation moderately, mutual defection minimally, and punish a cooperating agent harshly if the opponent defects. Repeating this game many times reveals long-term emergent behavior, especially regarding trust and retaliation.

This project simulates these repeated interactions across a wide variety of strategies and allows users to:

1.  Run real-time matches between any two strategies
2.  Play manually as a Human strategy
3.  Monitor results using a live chart and history log
4.  Build custom strategies using JavaScript
5.  Store strategies on a backend database or locally
6.  Run full round-robin tournaments with scoreboards
7.  Compare top-performing strategies with summaries
8.  View and download tournament history (CSV + JSON)

The end result is a highly interactive environment where both beginners and advanced users can analyze strategic behavior.

File & Feature Breakdown

1. index.html — Main Interface

This file defines the structure of the user interface, including:

->The Strategy Gallery slider, displaying all built-in and custom strategies
->Buttons for Play and Match on each strategy card
->The Match Arena, where users can start a match and view:
Live score updates
Move history (C/D each round)
Cooperation rate
Chart.js-powered score graph
->The Tournament Panel, where users choose strategies and generate a full leaderboard
->The Custom Strategy Editor, featuring:
Strategy code input
Description fields
Import/Export options
Quick Test mode
Save (server or local)

A key design goal was ensuring the interface works well on both wide monitors and smaller screens. A horizontal slider with snapping behavior handles the gallery display, while the rest of the layout is vertical for clarity.

2. app.js — Core Logic (Match Engine + UI System)

This is the largest and most complex file in the project (≈2000+ lines). It contains:

Full catalog of 16 canonical Axelrod strategies, including:

-> Tit for Tat
-> Grim Trigger
-> Pavlov
-> Random
-> Prober
-> Generous TFT
-> uspicious TFT
-> Two-Tits-for-Tat
-> Adaptive strategy
-> And several others…

Each strategy is defined through a factory function returning an object containing:

-> init()
-> move(round)
-> receiveResult(myMove, oppMove)

This allows strategies to be stateful and reactive.

Human Strategy Implementation - Allows keyboard inputs ("C" / "D") for playing manually.

Match Engine (runMatch)

Executes turn-by-turn matches with support for:

-> Noise (random flips)
-> Asynchronous moves (for Human strategy)
-> Step callbacks for UI updates
-> Full history construction

Tournament Engine - Runs complete round-robin tournaments with scoring and cooperation metrics.

Custom Strategy System

User code is safely evaluated inside a factory, with fallback guards to prevent crashes.
Custom strategies may be saved:

-> Server-side (/api/strategies)
-> Locally (via localStorage)
-> Edit/Delete actions appear via an ellipsis menu.

Recent Tournament Viewer (Modal)

Displays:

Summary
-> Top performers
-> Full leaderboard
-> CSV export
-> JSON view

This modal appears dynamically and overlays the main view.

Strategy Gallery Slider Controls

Handles dragging, snapping, and overflow behavior.

Together, these components form the interactive engine powering the entire simulator.
