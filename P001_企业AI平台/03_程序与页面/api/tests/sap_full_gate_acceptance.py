from pathlib import Path

LAUNCHER = Path(__file__).parents[2] / "scripts" / "启动开发.cmd"

def test_full_sap_gate_is_enabled_after_verified_activation():
    text = LAUNCHER.read_text(encoding="utf-8-sig")
    for gate in ('P001_SAP_FULL_V1_2','P001_SAP_STAGED_V1_1','P001_SAP_FULL_STAGED_V1_3'):
        assert f'if not defined {gate} set "{gate}=1"' in text, gate+' must respect explicit opt-out'

if __name__ == '__main__':
    test_full_sap_gate_is_enabled_after_verified_activation()
    print('sap full gate acceptance: PASS')
