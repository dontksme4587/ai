"""Shared enterprise-brain configuration loaded from api/src/config."""
import json
import os
from pathlib import Path

_PATH=Path(__file__).parents[2]/'config'/'enterprise_brain.json'
_CACHE=None

def settings():
    global _CACHE
    if _CACHE is None:
        _CACHE=json.loads(_PATH.read_text(encoding='utf8'))
    return _CACHE

def section(name):
    return settings().get(name,{})

def value(section_name,key):
    item=section(section_name).get(key,{})
    return item.get('value') if isinstance(item,dict) else item

def number(section_name,key):
    return int(value(section_name,key))

def decimal(section_name,key):
    return float(value(section_name,key))

def env_enabled(name):
    return os.environ.get(name)=='1'
