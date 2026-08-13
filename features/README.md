# features/

Feature-module convention. Each ecommerce capability (products, cart,
orders, customers, …) gets its own directory here once business
implementation begins:

    features/
      <feature>/
        components/
        hooks/
        services/
        repositories/
        validators/
        types/

No feature modules are created as part of the backend foundation (PL-01).
