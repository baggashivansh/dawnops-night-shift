# Synthetic competition/demo material — intentionally broken, not a real product

Never edit `broken/` during detection. Its one seeded difference from `clean/` is taxing the undiscounted subtotal, overcharging discounted orders when rounding differs.

Use integer cents. Sum unit price × quantity, subtract the percentage discount rounded half up, then tax that discounted amount at 8% rounded half up. Shipping is free from 5000 discounted cents, otherwise 500. Total is discounted amount plus tax and shipping. Prices and quantities are nonnegative integers; discount is an integer from 0 through 100.
