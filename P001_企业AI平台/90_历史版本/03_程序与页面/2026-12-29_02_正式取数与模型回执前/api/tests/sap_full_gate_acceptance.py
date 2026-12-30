from pathlib import Path

LAUNCHER = Path(__file__).parents[2] / "scripts" / "启动开发.cmd"

def test_full_sap_gate_is_enabled_after_verified_activation():
    text = LAUNCHER.read_text(encoding="utf-8-sig")
    assert 'P001_SAP_FULL_V1_2=1' in text, 'verified SAP full gate is not enabled in launcher'
    assert 'P001_SAP_FULL_STAGED_V1_3=1' not in text, 'staged gate must remain disabled until staged executor exists'

if __name__ == '__main__':
    test_full_sap_gate_is_enabled_after_verified_activation()
    print('sap full gate acceptance: PASS')
