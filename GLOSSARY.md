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

**Product**:
A kind of goods that the shop keeps in stock.
_Avoid_: Item, good, article

**SKU**:
The code by which the shop identifies a Product. No two Products share one, and letter case does not matter.
_Avoid_: Article, product code, barcode

**Unit**:
The measure in which a Product is counted: piece, kilogram, litre or metre. Only pieces are always whole.
_Avoid_: Measure, unit of measure

**Archived Product**:
A Product that the shop no longer trades in but whose record and history are kept.
_Avoid_: Deleted, inactive, disabled (used for Employees)

**Movement**:
One recorded change of stock, covering one or more Products and made by one Employee: either a Receipt or an Issue. It never changes after it is recorded.
_Avoid_: Transaction, operation, invoice, document

**Receipt**:
A Movement that brings Products into stock. Its Reason is Delivery, Return or Correction.
_Avoid_: Income, purchase

**Issue**:
A Movement that takes Products out of stock. Its Reason is Sale, Write-off or Correction.
_Avoid_: Write-off (as a name for every Issue), expense, shipment

**Reason**:
Why a Movement happened. Every Movement has exactly one.
_Avoid_: Type, status, category

**Delivery**:
The Reason of a Receipt of Products from a supplier.
_Avoid_: Supply, purchase

**Return**:
The Reason of a Receipt of Products that a customer brought back.
_Avoid_: Refund

**Sale**:
The Reason of an Issue of Products that a customer bought.
_Avoid_: Order, write-off

**Write-off**:
The Reason of an Issue of Products that the shop lost, damaged or used itself.
_Avoid_: Sale, disposal

**Correction**:
The Reason of a Receipt or an Issue that brings the Balance in line with the real stock, for example after a wrong Movement or a stock count.
_Avoid_: Adjustment, edit, reversal

**Balance**:
The quantity of a Product currently in stock. It is never negative.
_Avoid_: Stock level, remainder, quantity on hand
