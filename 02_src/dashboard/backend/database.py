"""
DATABASE — SQLite Helper
=========================
save_df   → replaces table (used for fresh runs)
append_df → appends rows (used for optimization runs)
load_df   → loads table into DataFrame
"""

import sqlite3
import pandas as pd

DB_PATH = "eval_platform.db"


def get_connection():
    return sqlite3.connect(DB_PATH)


def save_df(df: pd.DataFrame, table_name: str) -> None:
    """Replaces existing table — use for first run."""
    conn = get_connection()
    df.to_sql(table_name, conn, if_exists="replace", index=False)
    conn.close()
    print(f"✅ Saved {len(df)} rows → '{table_name}'")


def append_df(df: pd.DataFrame, table_name: str) -> None:
    """Appends rows — use for optimization runs to keep all versions."""
    conn = get_connection()
    df.to_sql(table_name, conn, if_exists="append", index=False)
    conn.close()
    print(f"✅ Appended {len(df)} rows → '{table_name}'")


def load_df(table_name: str) -> pd.DataFrame:
    """Loads table into DataFrame."""
    conn = get_connection()
    df   = pd.read_sql(f"SELECT * FROM {table_name}", conn)
    conn.close()
    print(f"✅ Loaded {len(df)} rows ← '{table_name}'")
    return df


def list_tables() -> list:
    """Shows all tables in the database."""
    conn   = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT name FROM sqlite_master WHERE type='table'")
    tables = [row[0] for row in cursor.fetchall()]
    conn.close()
    return tables


def clear_table(table_name: str) -> None:
    """Clears all rows from a table — use to start fresh."""
    conn = get_connection()
    conn.execute(f"DELETE FROM {table_name}")
    conn.commit()
    conn.close()
    print(f"🗑  Cleared table '{table_name}'")
