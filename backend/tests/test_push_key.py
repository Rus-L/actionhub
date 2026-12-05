from py_vapid import Vapid

from app.services.push import signing_key


def test_a_pem_saved_as_one_line_loads():
    key = Vapid()
    key.generate_keys()
    stored = key.private_pem().decode().replace("\n", "\\n")
    loaded = signing_key(stored)
    assert isinstance(loaded, Vapid)
    assert loaded.public_key is not None
