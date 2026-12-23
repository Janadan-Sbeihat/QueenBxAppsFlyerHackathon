"""Postgres adapter that matches the Supabase table/rpc calls used by the API.

Used only with CYBER_ESCAPE_STORE=postgres and LOCAL_DATABASE_URL. This
keeps local verification on a real database without touching shared Supabase.
"""

from __future__ import annotations

import os
from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Json

from .db import DatabaseNotConfigured


def _adapt(value):
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, Decimal):
        return int(value) if value == int(value) else float(value)
    if isinstance(value, list):
        return [_adapt(item) for item in value]
    if isinstance(value, dict):
        return {key: _adapt(item) for key, item in value.items()}
    return value


def _row(row):
    return {key: _adapt(value) for key, value in row.items()} if row else row


class Result:
    def __init__(self, data):
        self.data = data


class LocalQuery:
    def __init__(self, client: "LocalPostgresClient", table: str):
        self.client = client
        self.table_name = table
        self.operation = "select"
        self.columns = "*"
        self.payload = None
        self.filters = []
        self.maximum = None
        self.order_key = None

    def select(self, columns):
        self.operation = "select"
        self.columns = columns
        return self

    def insert(self, payload):
        self.operation = "insert"
        self.payload = payload
        return self

    def update(self, payload):
        self.operation = "update"
        self.payload = payload
        return self

    def eq(self, key, value):
        self.filters.append((key, value))
        return self

    def limit(self, value):
        self.maximum = value
        return self

    def order(self, key):
        self.order_key = key
        return self

    def execute(self):
        return self.client.execute_query(self)


class LocalRpc:
    def __init__(self, client: "LocalPostgresClient", name: str, args: dict):
        self.client = client
        self.name = name
        self.args = args or {}

    def execute(self):
        return self.client.execute_rpc(self.name, self.args)


class LocalPostgresClient:
    def __init__(self, dsn: str):
        self.dsn = dsn

    def table(self, name: str) -> LocalQuery:
        return LocalQuery(self, name)

    def rpc(self, name: str, args: dict) -> LocalRpc:
        return LocalRpc(self, name, args)

    def connect(self):
        return psycopg.connect(self.dsn, row_factory=dict_row)

    def execute_query(self, query: LocalQuery) -> Result:
        table = query.table_name
        if not table.replace("_", "").isalnum():
            raise ValueError("Invalid table name")
        with self.connect() as conn:
            with conn.cursor() as cur:
                if query.operation == "insert":
                    payload = dict(query.payload)
                    columns = list(payload)
                    values = [Json(payload[column]) if isinstance(payload[column], (dict, list)) else payload[column] for column in columns]
                    placeholders = ", ".join(["%s"] * len(columns))
                    sql = f'insert into public.{table} ({", ".join(columns)}) values ({placeholders}) returning *'
                    cur.execute(sql, values)
                    rows = [_row(row) for row in cur.fetchall()]
                    conn.commit()
                    return Result(rows)

                where, params = self._where(query.filters)
                if query.operation == "update":
                    assignments = []
                    update_params = []
                    for key, value in query.payload.items():
                        assignments.append(f"{key} = %s")
                        update_params.append(Json(value) if isinstance(value, (dict, list)) else value)
                    sql = f"update public.{table} set {', '.join(assignments)}{where} returning *"
                    cur.execute(sql, update_params + params)
                    rows = [_row(row) for row in cur.fetchall()]
                    conn.commit()
                    return Result(rows)

                columns = query.columns if query.columns != "*" else "*"
                sql = f"select {columns} from public.{table}{where}"
                if query.order_key:
                    sql += f" order by {query.order_key}"
                if query.maximum is not None:
                    sql += " limit %s"
                    params = params + [query.maximum]
                cur.execute(sql, params)
                return Result([_row(row) for row in cur.fetchall()])

    def _where(self, filters):
        if not filters:
            return "", []
        clauses = []
        params = []
        for key, value in filters:
            clauses.append(f"{key} = %s")
            params.append(value)
        return " where " + " and ".join(clauses), params

    def execute_rpc(self, name: str, args: dict) -> Result:
        if not name.replace("_", "").isalnum():
            raise ValueError("Invalid function name")
        keys = list(args)
        placeholders = ", ".join(f"{key} := %s" for key in keys)
        sql = f"select public.{name}({placeholders}) as result"
        values = [Json(args[key]) if isinstance(args[key], (dict, list)) else args[key] for key in keys]
        with self.connect() as conn:
            with conn.cursor() as cur:
                try:
                    cur.execute(sql, values)
                except psycopg.Error as error:
                    conn.rollback()
                    raise _as_api_error(error) from error
                row = cur.fetchone()
                conn.commit()
        result = row["result"] if row else None
        if isinstance(result, list) and result and not isinstance(result[0], dict):
            return Result(result)
        return Result(result)


def _as_api_error(error: psycopg.Error):
    from postgrest.exceptions import APIError

    message = str(error).split("\n")[0]
    return APIError({
        "message": message,
        "code": getattr(error, "sqlstate", None),
        "hint": None,
        "details": None,
    })


def get_local_postgres() -> LocalPostgresClient:
    dsn = os.getenv("LOCAL_DATABASE_URL", "").strip()
    if not dsn:
        raise DatabaseNotConfigured("LOCAL_DATABASE_URL is not set")
    return LocalPostgresClient(dsn)
