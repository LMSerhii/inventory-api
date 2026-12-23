# Inventory

The stock of a small shop and the people who work with it.

## Language

**Employee**:
A person who works at the shop and has access to the inventory, whatever their Role.
_Avoid_: User, account, worker

**Role**:
The level of access an Employee has. Every Employee has exactly one.
_Avoid_: Position, permission, group

**Super Admin**:
The Role of the single Employee who manages all other Employees and is the only one who changes Roles.
_Avoid_: Owner, root

**Admin**:
The Role of an Employee who manages Managers and Staff but cannot change Roles.
_Avoid_: Administrator, supervisor

**Manager**:
A Role below Admin, without the right to manage Employees.

**Staff**:
The lowest Role.
_Avoid_: Worker, stock clerk, employee (as a Role name)

**Disabled Employee**:
An Employee whose access has been withdrawn but whose record is kept.
_Avoid_: Deleted, fired, blocked

**Temporary Password**:
A generated password that an Employee must replace with their own before doing anything else.
_Avoid_: Initial password, default password
