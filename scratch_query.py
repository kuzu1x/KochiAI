import sqlite3
import json
import os

db_path = 'engine/kochi.db'

if not os.path.exists(db_path):
    print(json.dumps({"error": f"{db_path} does not exist."}))
    exit(1)

try:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    
    cursor.execute("SELECT name FROM sqlite_master WHERE type='table';")
    tables = [t[0] for t in cursor.fetchall()]
    
    result = {}
    for table in tables:
        cursor.execute(f"SELECT count(*) FROM {table}")
        count = cursor.fetchone()[0]
        
        sample = None
        if count > 0:
            cursor.execute(f"SELECT * FROM {table} LIMIT 1")
            row = cursor.fetchone()
            sample = dict(row)
            
        result[table] = {'count': count, 'sample': sample}
        
    print(json.dumps(result, indent=2))
except Exception as e:
    print(json.dumps({"error": str(e)}))
