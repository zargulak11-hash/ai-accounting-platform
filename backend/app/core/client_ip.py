"""Client IP address behind reverse proxies, and IP masking for display and audit (Module 01.1-H).

``X-Forwarded-For`` is honoured only when the direct peer is a configured trusted proxy; the client address is
then the right-most entry that is not itself a trusted proxy. Anything unparsable is ignored.
"""

import ipaddress
from functools import lru_cache

from app.core.config import get_settings

IPNetwork = ipaddress.IPv4Network | ipaddress.IPv6Network


@lru_cache
def _trusted_networks() -> tuple[IPNetwork, ...]:
    return tuple(ipaddress.ip_network(p, strict=False) for p in get_settings().trusted_proxies)


def _parse(value: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    try:
        return ipaddress.ip_address(value.strip())
    except ValueError:
        return None


def _is_trusted(address: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return any(address in network for network in _trusted_networks())


def resolve_client_ip(peer: str | None, forwarded_for: str | None) -> str | None:
    peer_address = _parse(peer) if peer else None
    if peer_address is None:
        return peer
    if not forwarded_for or not _is_trusted(peer_address):
        return str(peer_address)
    for hop in reversed(forwarded_for.split(",")):
        address = _parse(hop)
        if address is None:
            break
        if not _is_trusted(address):
            return str(address)
    return str(peer_address)


def mask_ip(value: str | None) -> str | None:
    """IPv4: keep /24 (``203.0.113.x``). IPv6: keep /48. Non-IP values (e.g. "testclient") pass through."""
    if value is None:
        return None
    address = _parse(value)
    if address is None:
        return value[:45]
    if isinstance(address, ipaddress.IPv4Address):
        network = ipaddress.ip_network(f"{address}/24", strict=False)
        return f"{str(network.network_address).rsplit('.', 1)[0]}.x"
    network6 = ipaddress.ip_network(f"{address}/48", strict=False)
    return f"{network6.network_address}/48"
