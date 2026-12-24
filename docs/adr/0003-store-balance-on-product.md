# Store the Balance on the Product

The Balance is stored on the Product and updated in the same transaction as the Movement, although it could be computed as the sum of the Product's Movements. We chose this so that PostgreSQL itself can reject a negative Balance with a check constraint, even when two Issues run at the same time; computing the sum would need explicit locking on every write. The cost is that the same number exists twice: any code that records a Movement must also update the Balance, or the two will disagree.
