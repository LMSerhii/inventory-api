# Use server-side sessions instead of JWT

An employee proves their identity with a random opaque token sent as `Authorization: Bearer <token>`; PostgreSQL stores only the token's hash. We chose this over JWT because logout must take effect immediately, and a stateless JWT stays valid until it expires. The cost is one database lookup per authenticated request, which is acceptable for a small shop.
