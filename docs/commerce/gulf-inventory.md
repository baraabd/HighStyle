# HighStyle · 681101a · جرد ما قبل التعديل

## Mongoose

|Model|Paths|Indexes|
|---|---|---|
|Cart|userId, products, totalAmount, checkoutRevision, _id, createdAt, updatedAt, __v|{"userId":1} UNIQUE|
|Category|name, description, type, image, company, _id, createdAt, updatedAt, __v||
|ComingSoon|email, createdAt, _id, __v|{"email":1} UNIQUE|
|Company|name, _id, createdAt, updatedAt, __v|{"name":1} UNIQUE|
|Coupon|name, code, startDate, endDate, allowFreeShipping, quantity, discountType, discountValue, minSpend, maxSpend, restrictionProducts, usageLimit, perCustomerLimit, statusActive, _id, __v|{"code":1} UNIQUE|
|Customer|firstname, lastname, email, password, authVersion, resetPasswordToken, resetPasswordExpire, _id, __v|{"email":1} UNIQUE|
|DigitalProduct|title, description, category, subcategory, SKU, price, discount, licenseType, fileFormat, fileSize, version, compatibility, tags, metaTitle, metaDescription, status, images, company, _id, createdAt, updatedAt, __v|{"SKU":1} UNIQUE|
|Favourite|userId, productId, productType, _id, createdAt, updatedAt, __v||
|Media|fileName, filePath, fileType, company, _id, createdAt, updatedAt, __v||
|Menu|name, isCouponEnabled, company, _id, __v||
|Notification|message, isNotified, _id, createdAt, updatedAt, __v||
|Order|cart, customer, products, finalTotal, amountMinor, currency, cartVersion, checkoutKey, checkoutRequestKey, activeCartKey, checkoutSessionId, checkoutUrl, checkoutEmail, checkoutSuccessUrl, checkoutCancelUrl, checkoutExpiresAt, checkoutCreateStartedAt, inventoryStatus, inventoryReservedAt, inventoryCommittedAt, inventoryReleasedAt, inventoryReleaseReason, reservationExpiresAt, reservationCheckedAt, reservationCheckAfter, reservationError, paymentIntentId, refundedAmountMinor, paymentStatus, orderStatus, shippingAddress.street, shippingAddress.city, shippingAddress.state, shippingAddress.postalCode, shippingAddress.country, trackingNumber, transaction, couponApplied, appliedCouponCode, _id, createdAt, updatedAt, __v|{"checkoutKey":1} UNIQUE sparse, {"activeCartKey":1} UNIQUE sparse, {"checkoutSessionId":1} UNIQUE sparse, {"paymentIntentId":1} sparse, {"inventoryStatus":1,"reservationCheckAfter":1}|
|Page|name, description, status, metaTitle, metaDescription, company, _id, createdAt, updatedAt, __v||
|PaymentEvent|_id, type, order, processedAt, __v||
|Permission|module, name, description, _id, createdAt, updatedAt, __v||
|PhysicalProduct|title, description, category, subcategory, SKU, price, discount, stockQuantity, reservedQuantity, metaTitle, metaDescription, colors, sizes, tags, status, images, company, _id, createdAt, updatedAt, __v|{"SKU":1} UNIQUE|
|ReceiptOutbox|_id, order, status, attempts, nextAttemptAt, leaseUntil, claimId, lastError, createdAt, updatedAt, __v|{"status":1,"nextAttemptAt":1,"leaseUntil":1}|
|Review|productId, userId, rating, comment, _id, createdAt, updatedAt, __v||
|SubCategory|name, description, type, category_id, company, image, _id, createdAt, updatedAt, __v||
|Transaction|order, user, transactionAmount, transactionStatus, paymentGateway, transactionId, createdAt, _id, __v|{"order":1} UNIQUE, {"transactionId":1} UNIQUE|
|User|firstname, lastname, email, password, authVersion, company, role, image, permissions, _id, __v|{"email":1} UNIQUE|
|Vendor|name, email, password, businessType, contactNumber, address, company, logo, status, permissions, _id, createdAt, updatedAt, __v|{"email":1} UNIQUE|

## GraphQL

```graphql
type AuthPayload {
  token: String!
  user: User!
}

enum BusinessType {
  Digital
  Physical
}

type Cart {
  createdAt: String!
  id: ID!
  products: [ProductInCart!]!
  totalAmount: Float!
  updatedAt: String!
  userId: ID!
}

input CartInput {
  products: [ProductInput!]!
  totalAmount: Float
  userId: ID!
}

enum CatalogSort {
  featured
  name
  priceHigh
  priceLow
}

type Category {
  description: String!
  id: ID!
  image: String
  name: String!
  subcategories: [Subcategory]
  type: ItemType!
}

type ComingSoon {
  createdAt: String!
  email: String!
  id: ID!
}

type Company {
  id: ID!
  name: String!
}

type Coupon {
  allowFreeShipping: Boolean!
  code: String!
  discountType: discountType!
  discountValue: Float!
  endDate: String!
  id: ID!
  maxSpend: Float
  minSpend: Float
  name: String!
  perCustomerLimit: Int
  quantity: Int!
  restrictionProducts: [ID!]!
  startDate: String!
  statusActive: Boolean!
  usageLimit: Int
}

type CouponPagination {
  coupons: [Coupon!]!
  currentPage: Int!
  total: Int!
  totalPages: Int!
}

input CreateCouponInput {
  allowFreeShipping: Boolean = false
  code: String!
  discountType: discountType!
  discountValue: Float!
  endDate: String!
  maxSpend: Float
  minSpend: Float
  name: String!
  perCustomerLimit: Int
  quantity: Int!
  restrictionProducts: [ID!]
  startDate: String!
  statusActive: Boolean = true
  usageLimit: Int
}

type CreateOrderResponse {
  discountApplied: Float!
  finalTotal: Float!
  orderId: ID!
  orderStatus: OrderStatus!
  paymentStatus: PaymentStatus!
  products: [OrderProduct!]!
  shippingAddress: ShippingAddressType!
  user: ID!
}

type CreateOrderResponses {
  order: String
  paymentIntentClientSecret: String
}

type Customer {
  email: String!
  firstname: String
  id: ID!
  lastname: String
}

type CustomerAuthPayload {
  customer: Customer!
  token: String!
}

input CustomerInput {
  email: String!
  firstname: String!
  lastname: String!
}

type CustomerResponse {
  email: String!
  firstname: String!
  id: ID!
  lastname: String!
}

type DashboardStats {
  earning: Float!
  message: Int!
  products: Int!
  vendors: Int!
}

type DeleteUserResponse {
  message: String!
  success: Boolean!
}

type DeleteVendorResponse {
  message: String!
  success: Boolean!
}

type DigitalProduct {
  SKU: String!
  category: Category
  compatibility: [String]
  createdAt: String
  description: String
  discount: Float
  fileFormat: String!
  fileSize: String!
  id: ID!
  images: [String]
  licenseType: LicenseType!
  metaDescription: String
  metaTitle: String
  price: Float!
  status: ProductStatus!
  subcategory: Subcategory
  tags: [String]
  title: String!
  updatedAt: String
  version: String
}

input DigitalProductInput {
  SKU: String!
  category: ID!
  compatibility: [String]
  description: String
  discount: Float
  fileFormat: String!
  fileSize: String!
  licenseType: LicenseType!
  metaDescription: String!
  metaTitle: String!
  price: Float!
  status: ProductStatus!
  subcategory: ID!
  tags: [String]!
  title: String!
  version: String
}

type DigitalProductPagination {
  currentPage: Int!
  products: [DigitalProduct]
  total: Int!
  totalPages: Int!
}

type Favourite {
  _id: ID!
  createdAt: String!
  productId: Product!
  productType: FavouriteItemType!
  updatedAt: String!
  userId: ID!
}

enum FavouriteItemType {
  DigitalProduct
  PhysicalProduct
}

input InvoiceInput {
  createdAt: String!
  finalTotal: Float!
  id: ID!
  orderStatus: String!
  paymentStatus: String!
  products: [OrderProductInput!]!
  shippingAddress: ShippingAddressInput!
  updatedAt: String!
  user: InvoiceUserInput!
}

input InvoiceUserInput {
  email: String!
  firstname: String!
  lastname: String!
}

enum ItemType {
  Digital
  Physical
}

enum LicenseType {
  lifetime
  multi_use
  single_use
}

type LoginAuthPayload {
  token: String!
  user: LoginUser!
}

type LoginUser {
  company: Company!
  email: String!
  firstname: String
  id: ID!
  image: String
  lastname: String
  permissions: [userPermission!]
  role: String
}

type Media {
  fileName: String!
  filePath: String!
  fileType: String!
  id: ID!
}

type Menu {
  company: ID!
  id: ID!
  isCouponEnabled: Boolean!
  name: String!
}

type MerchantProductSuggestion {
  colors: [String!]!
  description: String!
  metaDescription: String!
  metaTitle: String!
  tags: [String!]!
  title: String!
}

input MerchantProductSuggestionInput {
  consent: Boolean!
  language: String!
  notes: String!
}

type MessageResponse {
  message: String!
}

type Mutation {
  AddOrder(cartId: ID!, customerId: ID!, locale: String, shippingAddress: ShippingAddressInput!): CreateOrderResponses
  addToFavourite(productId: ID!, productType: FavouriteItemType!, userId: ID!): Favourite
  cancelCheckout(orderId: ID!): Order
  createCart(input: CartInput!): Cart
  createCategory(description: String, image: Upload, name: String!, type: ItemType!): Category
  createCoupon(input: CreateCouponInput!): Coupon!
  createCustomer(input: CustomerInput!, password: String!): CustomerResponse!
  createDigitalProduct(images: [Upload], input: DigitalProductInput): DigitalProduct
  createMenu(isCouponEnabled: Boolean!, name: String!): Menu!
  createOrder(couponCode: String, products: [OrderProductInput!]!, shippingAddress: ShippingAddressInput!, userId: ID!): CreateOrderResponse
  createPage(input: PageInput!): Page
  createPhysicalProduct(images: [Upload], input: PhysicalProductInput): PhysicalProduct
  createSubcategory(categoryId: ID!, description: String, image: Upload, name: String!, type: ItemType): Subcategory
  createUser(image: Upload, input: UserInput!): OutputUser!
  createVendor(input: VendorInput!, logo: Upload, password: String!, permissions: [String]!): VendorResponse!
  deleteCart(cartId: ID!, productId: ID!): Cart
  deleteCategory(id: ID!): Boolean
  deleteCoupons(ids: [ID!]!): Boolean!
  deleteDigitalProduct(id: ID!): Boolean
  deleteImage(imageIds: [ID!]): Boolean!
  deleteMenu(id: ID!): Boolean!
  deleteOldPendingOrders: Int
  deletePage(id: ID!): Page
  deletePhysicalProduct(id: ID!): Boolean
  deleteSubcategory(id: ID!): Boolean
  deleteUser(userId: ID!): DeleteUserResponse!
  deleteVendor(id: ID!): DeleteVendorResponse!
  forgetPassword(email: String!): MessageResponse
  login(email: String!, password: String!, rememberMe: Boolean!): LoginAuthPayload!
  loginCustomer(email: String!, password: String!): CustomerAuthPayload!
  logout: Boolean!
  notifyMe(email: String!): String
  register(image: Upload, input: RegisterInput!): AuthPayload!
  removeFromFavourite(productId: ID!, productType: FavouriteItemType!, userId: ID!): String
  resetPassword(newPassword: String!, token: String!): MessageResponse
  sendInvoiceEmail(invoice: InvoiceInput!, pdfBase64: String!): Boolean
  suggestPhysicalProduct(image: Upload, input: MerchantProductSuggestionInput!): MerchantProductSuggestion!
  updateCart(cartId: ID!, newQuantity: Int!, productId: ID!): Cart
  updateCategory(description: String, id: ID!, image: Upload, name: String, type: ItemType): Category
  updateCoupon(id: ID!, input: CreateCouponInput!): Coupon!
  updateDigitalProduct(deleteImages: [String], id: ID!, images: [Upload], input: UpdateDigitalProductInput): DigitalProduct
  updateMe(image: Upload, input: UpdateMeInput!): User!
  updateMenu(id: ID!, isCouponEnabled: Boolean, name: String): Menu!
  updateOrderStatus(orderId: ID!, orderStatus: OrderStatus!, paymentStatus: PaymentStatus!): Order
  updatePage(id: ID!, input: PageInput!): Page
  updatePhysicalProduct(deleteImages: [String], id: ID!, images: [Upload], input: UpdatePhysicalProductInput): PhysicalProduct
  updateReview(comment: String, productId: ID!, rating: Int, userId: ID!): Response
  updateSubcategory(description: String, id: ID!, image: Upload, name: String, type: ItemType): Subcategory
  updateTransactionStatus(transactionId: ID!, transactionStatus: TransactionStatus!): Transaction
  updateUser(image: String, input: UpdateUserInput, userId: ID!): OutputUser!
  updateVendor(id: ID!, input: UpdateVendorInput, logo: Upload, password: String, permissions: [String]): VendorResponse!
  uploadImages(images: [Upload!]): UploadResponse!
  writeReview(comment: String!, productId: ID!, rating: Int!, userId: ID!): Response
}

type Notification {
  createdAt: String!
  id: ID!
  isNotified: Boolean!
  message: String!
}

type Order {
  createdAt: String!
  currency: String
  finalTotal: Float!
  id: ID!
  inventoryStatus: String
  orderStatus: OrderStatus!
  paymentStatus: PaymentStatus!
  products: [OrderProduct!]!
  reservationExpiresAt: String
  shippingAddress: ShippingAddressType
  updatedAt: String!
  user: User!
}

type OrderProduct {
  color: String
  productId: ID!
  productType: ProductType!
  quantity: Int!
  size: String
  title: String
  totalAmountMinor: Int
  unitAmountMinor: Int
}

input OrderProductInput {
  productId: ID!
  productType: ProductType!
  quantity: Int!
}

enum OrderStatus {
  CANCELED
  COMPLETED
  DELIVERED
  PENDING
  SHIPPED
}

type OutputUser {
  company: String
  email: String!
  firstname: String!
  id: ID!
  image: String
  lastname: String!
  permissions: [ID!]!
  role: String
}

type Page {
  _id: ID!
  company: ID!
  createdAt: String!
  description: String!
  metaDescription: String!
  metaTitle: String!
  name: String!
  status: Boolean!
  updatedAt: String!
}

input PageInput {
  description: String!
  metaDescription: String!
  metaTitle: String!
  name: String!
  status: Boolean
}

type PaginatedCategories {
  categories: [Category]
  currentPage: Int!
  total: Int!
  totalPages: Int!
}

type PaginatedImages {
  currentPage: Int!
  images: [Media]!
  totalCount: Int!
  totalPages: Int!
}

type PaginatedOrders {
  currentPage: Int!
  orders: [Order!]!
  totalCount: Int!
  totalPages: Int!
}

type PaginatedSubcategories {
  currentPage: Int!
  subcategories: [Subcategory]
  total: Int!
  totalPages: Int!
}

type PaginatedTransactions {
  currentPage: Int!
  totalCount: Int!
  totalPages: Int!
  transactions: [Transaction!]!
}

type PaginatedUserList {
  currentPage: Int!
  totalCount: Int!
  totalPages: Int!
  users: [OutputUser]
}

input PaginationInput {
  limit: Int!
  page: Int!
}

enum PaymentStatus {
  CASH_ON_DELIVERY
  FAILED
  PAID
  PARTIALLY_REFUNDED
  PENDING
  REFUNDED
}

type Permission {
  description: String!
  id: ID!
  module: String!
  name: String!
}

type PhysicalProduct {
  SKU: String!
  availableQuantity: Int!
  category: Category
  colors: [String]
  createdAt: String
  description: String
  discount: Float
  id: ID!
  images: [String]
  metaDescription: String
  metaTitle: String
  price: Float!
  sizes: [String]
  status: ProductStatus!
  stockQuantity: Int!
  subcategory: Subcategory
  tags: [String]
  title: String!
  updatedAt: String
}

input PhysicalProductInput {
  SKU: String!
  category: ID!
  colors: [String]!
  description: String!
  discount: Float!
  metaDescription: String!
  metaTitle: String!
  price: Float!
  sizes: [String]!
  status: ProductStatus!
  stockQuantity: Int!
  subcategory: ID!
  tags: [String]!
  title: String!
}

type PhysicalProductPagination {
  currentPage: Int!
  products: [PhysicalProduct]
  total: Int!
  totalPages: Int!
}

type Product {
  _id: ID!
  colors: [String]
  images: [String]
  price: Float
  sizes: [String]
  status: String
  title: String
}

type ProductInCart {
  ProductID: ID!
  _id: ID!
  color: String
  image: String
  price: Float!
  quantity: Int!
  size: String
  title: String!
  totalAmount: Float!
}

input ProductInput {
  ProductID: ID!
  color: String
  price: Float!
  quantity: Int!
  size: String
  title: String!
  totalAmount: Float!
}

enum ProductStatus {
  Available
  Unavailable
}

enum ProductType {
  DIGITAL
  PHYSICAL
}

type Query {
  GetMyOrder(customerId: ID!, orderId: ID): [Order]
  categories(pagination: PaginationInput): PaginatedCategories
  categorieslist: [Category!]!
  category(id: ID!): Category
  currentCustomer: Customer!
  digitalProduct(id: ID!): DigitalProduct
  digitalProducts(inStock: Boolean, pagination: PaginationInput, search: String, sort: CatalogSort): DigitalProductPagination
  getAllCardDashboard: DashboardStats!
  getAllCoupons(pagination: PaginationInput): CouponPagination
  getAllEmails: [ComingSoon!]!
  getAllImages(limit: Int!, page: Int!): PaginatedImages!
  getAllNotification: [Notification!]!
  getAllOrders(limit: Int, page: Int): PaginatedOrders
  getAllTransactions(limit: Int, page: Int): PaginatedTransactions
  getCart(userId: ID!): Cart
  getCarts: [Cart!]!
  getCouponByID(id: ID!): Coupon
  getFavourites(userId: ID!): [Favourite]
  getOrderById(id: ID!): Order
  getPage(id: ID!): Page
  getReviews(productId: ID!): [Review!]!
  getTransactionById(id: ID!): Transaction
  listPages: [Page]
  me: User
  menu(id: ID!): Menu
  menus: [Menu!]!
  merchantDigitalProduct(id: ID!): DigitalProduct
  merchantDigitalProducts(inStock: Boolean, pagination: PaginationInput, search: String, sort: CatalogSort, status: ProductStatus): DigitalProductPagination!
  merchantPhysicalProduct(id: ID!): PhysicalProduct
  merchantPhysicalProducts(inStock: Boolean, pagination: PaginationInput, search: String, sort: CatalogSort, status: ProductStatus): PhysicalProductPagination!
  merchantProductAiEnabled: Boolean!
  permissions: [Permission]
  physicalProduct(id: ID!): PhysicalProduct
  physicalProducts(inStock: Boolean, pagination: PaginationInput, search: String, sort: CatalogSort): PhysicalProductPagination
  subcategories(pagination: PaginationInput): PaginatedSubcategories
  subcategorieslist: [Subcategory!]!
  subcategory(id: ID!): Subcategory
  userById(userId: ID!): OutputUser!
  userlist: [OutputUser!]!
  users(limit: Int, page: Int): PaginatedUserList!
  vendorById(vendorId: ID!): VendorResponse
  vendors(limit: Int, page: Int): VendorsPage
}

input RegisterInput {
  company: String
  email: String!
  firstname: String!
  lastname: String!
  password: String!
}

type Response {
  message: String!
}

type Review {
  comment: String!
  createdAt: String!
  id: ID!
  productId: ID!
  rating: Int!
  updatedAt: String!
  userId: Reviewer!
}

type Reviewer {
  firstname: String!
  id: ID!
  lastname: String!
}

input ShippingAddressInput {
  city: String!
  country: String!
  postalCode: String!
  state: String!
  street: String!
}

type ShippingAddressType {
  city: String!
  country: String!
  postalCode: String!
  state: String!
  street: String!
}

type Subcategory {
  category: Category!
  description: String!
  id: ID!
  image: String
  name: String!
  type: ItemType!
}

type Transaction {
  createdAt: String!
  id: ID!
  order: Order
  paymentGateway: String!
  transactionAmount: Float!
  transactionId: String!
  transactionStatus: TransactionStatus!
}

enum TransactionStatus {
  FAILED
  PARTIALLY_REFUNDED
  PENDING
  REFUNDED
  SUCCESSFUL
}

input UpdateDigitalProductInput {
  SKU: String
  category: ID!
  compatibility: [String]
  description: String
  discount: Float
  fileFormat: String
  fileSize: String
  licenseType: LicenseType
  metaDescription: String
  metaTitle: String
  price: Float
  status: ProductStatus
  subcategory: ID!
  tags: [String]
  title: String
  version: String
}

input UpdateMeInput {
  company: String
  email: String
  firstname: String
  image: String
  lastname: String
}

input UpdatePhysicalProductInput {
  SKU: String
  category: ID!
  colors: [String]
  description: String
  discount: Float
  metaDescription: String
  metaTitle: String
  price: Float
  sizes: [String]
  status: ProductStatus
  stockQuantity: Int
  subcategory: ID!
  tags: [String]
  title: String
}

input UpdateUserInput {
  email: String
  firstname: String
  lastname: String
  password: String
  permissions: [ID!]
}

input UpdateVendorInput {
  address: String
  businessType: BusinessType
  contactNumber: String
  email: String
  name: String
}

"""The `Upload` scalar type represents a file upload."""
scalar Upload

type UploadResponse {
  images: [Media]!
  success: Boolean!
}

type User {
  company: String
  email: String!
  firstname: String
  id: ID!
  image: String
  lastname: String
  permissions: [userPermission!]
  role: String
}

input UserInput {
  email: String!
  firstname: String!
  lastname: String!
  password: String!
  permissions: [ID!]!
}

input VendorInput {
  address: String!
  businessType: BusinessType!
  contactNumber: String!
  email: String!
  name: String!
}

type VendorResponse {
  address: String!
  businessType: BusinessType!
  company: ID!
  contactNumber: String!
  email: String!
  id: ID!
  logo: String
  name: String!
  permissions: [String]!
  status: String!
}

type VendorsPage {
  currentPage: Int!
  perPage: Int!
  totalCount: Int!
  totalPages: Int!
  vendors: [VendorResponse]!
}

enum discountType {
  fixed
  percentage
}

type userPermission {
  description: String
  id: ID
  module: String
  name: String
}
```

## JavaScript and TypeScript declarations, state and GraphQL documents

One row per source with named types, React state, reducers, context, store, data hooks or GraphQL documents. This snapshot excludes tests, assets and generated builds. Inline and inferred state is identified by its binding and initializer hook. Legacy API/src is disconnected.

| Path | Declarations |
|---|---|
| `API/Domain/commerceContracts.js` | ProductType, ProductStatus, LicenseType, InventoryStatus, PaymentStatus, TransactionStatus, OrderStatus |
| `API/GraphQL/Resolver/emailResolver.js` | transporter (nodemailer.createTransport) |
| `API/GraphQL/Resolver/productResolver.js` | merchantAiUserLimit (createAttemptLimiter), merchantAiCompanyLimit (createAttemptLimiter), merchantAiGlobalLimit (createAttemptLimiter) |
| `API/GraphQL/TypeDef/cartTypeDef.js` | cartTypeDefs |
| `API/GraphQL/TypeDef/categorySubcategoryTypeDef.js` | categorySubcategoryTypeDef |
| `API/GraphQL/TypeDef/comingsoonTypeDef.js` | comingsoonTypeDef |
| `API/GraphQL/TypeDef/couponTypeDef.js` | couponTypeDef |
| `API/GraphQL/TypeDef/customerTypeDef.js` | customerTypeDef |
| `API/GraphQL/TypeDef/dashboardTypeDef.js` | dashboardTypeDef |
| `API/GraphQL/TypeDef/emailTypeDef.js` | emailTypeDef |
| `API/GraphQL/TypeDef/favouriteTypeDef.js` | favouriteTypeDef |
| `API/GraphQL/TypeDef/index.js` | typeDefs |
| `API/GraphQL/TypeDef/mediaTypeDef.js` | mediaTypeDef |
| `API/GraphQL/TypeDef/menuTypeDef.js` | menuTypeDefs |
| `API/GraphQL/TypeDef/notificationTypeDef.js` | notificationTypeDefs |
| `API/GraphQL/TypeDef/orderTypeDef.js` | orderTypeDefs |
| `API/GraphQL/TypeDef/pageTypeDef.js` | pageTypeDef |
| `API/GraphQL/TypeDef/permissionsTypeDef.js` | permissionsTypeDef |
| `API/GraphQL/TypeDef/productTypeDef.js` | productTypeDef |
| `API/GraphQL/TypeDef/reviewTypeDef.js` | reviewTypeDef |
| `API/GraphQL/TypeDef/salesTypeDef.js` | salesTypeDef |
| `API/GraphQL/TypeDef/userTypeDef.js` | userTypeDefs |
| `API/GraphQL/TypeDef/vendorTypeDef.js` | vendorTypeDefs |
| `API/GraphQL/support/mergeResolvers.js` | Resolver, ResolverMap, NamedResolvers |
| `API/Security/resolverPolicy.js` | limitAuth (createAttemptLimiter) |
| `API/Services/maisonProductAi.js` | stream (file.createReadStream) |
| `API/Utilities/CustomError.js` | CustomError |
| `API/Utilities/sendEmail.js` | transporter (createMailTransport) |
| `API/server.js` | http (createServer), transporter (require("./Services/mailTransport").createMailTransport) |
| `backend/src/CommonComponents/CommonBreadcrumb.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/CommonComponents/CommonDropzone.tsx` | fileInput (document.createElement) |
| `backend/src/CommonComponents/DataTable.tsx` | [open, setOpen] (useState), [selectedRow, setSelectedRow] (useState), [data, setData] (useState), [name, setName] (useState), [description, setDescription] (useState), [type, setType] (useState), [image, setImage] (useState), [imagePreview, setImagePreview] (useState), [deleteCategory] (useMutation), [deleteSubCategory] (useMutation), [updateCategory] (useMutation), [updateSubCategory] (useMutation), { data: allCategoriesData } (useQuery), route (usePathname), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/CommonComponents/Pagination.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Coupons/CouponList/index.tsx` | [isDeleteId, setIsDeleteId] (useState), [modalOpen, setModalOpen] (useState), [isDeleting, setIsDeleting] (useState), [rowsPerPage, setRowsPerPage] (useState), [page, setPage] (useState), { data: allCouponData, refetch, loading } (useQuery), [deleteCoupon] (useMutation), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Coupons/CreateCoupons/CouponTabs/GeneralCouponForm.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Coupons/CreateCoupons/CouponTabs/GeneralFormBottom.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Coupons/CreateCoupons/CouponTabs/GeneralFormTop.tsx` | FormData, GeneFormTopProps, { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Coupons/CreateCoupons/CouponTabs/RestrictionCouponForm.tsx` | Product, FormData, RestrictionFormProps, [products, setProducts] (useState), { data: allPhysicalProductData } (useQuery), { data: allDigitalProductData } (useQuery), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Coupons/CreateCoupons/CouponTabs/UsageCouponForm.tsx` | FormData, UsageFormProps, { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Coupons/CreateCoupons/CouponTabs/index.tsx` | FormData, [formData, setFormData] (useState), [errors, setErrors] (useState), [selectedIndex, setSelectedIndex] (useState), [loading, setLoading] (useState), [createCoupon] (useMutation), [updateCoupon] (useMutation), searchParams (useSearchParams), { i18LangStatus } (useAppSelector), { t } (useTranslation), { data: couponByID, refetch, loading: fetching } (useQuery) |
| `backend/src/Components/Coupons/CreateCoupons/index.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Dashboard/LatestOrders.tsx` | { data, loading, refetch } (useQuery), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Dashboard/TopDashboardCards.tsx` | { data: cardData, refetch } (useQuery), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Dashboard/index.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/DummyLogin/LoginTabsDummy/LoginForm.tsx` | { i18LangStatus } (useAppSelector), [showPassWord, setShowPassWord] (useState), router (useRouter) |
| `backend/src/Components/Invoice/index.tsx` | jsPDF, { i18LangStatus } (useAppSelector), { t } (useTranslation), { data, loading, refetch } (useQuery), [sendInvoice] (useMutation) |
| `backend/src/Components/Localization/CurrencyRates/index.tsx` | [loading, setLoading] (useState) |
| `backend/src/Components/Localization/Taxes/index.tsx` | [loading, setLoading] (useState) |
| `backend/src/Components/Localization/Translations/index.tsx` | [loading, setLoading] (useState) |
| `backend/src/Components/Maison/CatalogStudio.tsx` | Entry, Permission, pathname (usePathname), [page,setPage] (useState), [searchText,setSearchText] (useState), [search,setSearch] (useState), [inStock,setInStock] (useState), account (useQuery), catalog (useQuery) |
| `backend/src/Components/Maison/MerchantAiAssist.tsx` | MerchantDraft, canvas (document.createElement), status (useQuery), [generate] (useMutation), [file,setFile] (useState), [preview,setPreview] (useState), [notes,setNotes] (useState), [consent,setConsent] (useState), [retain,setRetain] (useState), [busy,setBusy] (useState), running (useRef), [draft,setDraft] (useState), [error,setError] (useState), [applied,setApplied] (useState), url (URL.createObjectURL) |
| `backend/src/Components/Maison/StaffSessionBoundary.tsx` | Permission, router (useRouter), { data, error, loading, refetch } (useQuery), [verified, setVerified] (useState), [storageError, setStorageError] (useState) |
| `backend/src/Components/Media/index.tsx` | Media, GetAllImagesResponse, FormData, [isDeleteId, setIsDeleteId] (useState), [modalOpen, setModalOpen] (useState), [formData, setFormData] (useState), [errors, setErrors] (useState), { data: allMediaData, refetch, loading } (useQuery), { i18LangStatus } (useAppSelector), { t } (useTranslation), [uploadMedia] (useMutation), [deleteMedia] (useMutation) |
| `backend/src/Components/Media/mediaUploader.tsx` | MediaUploaderProps, fileInput (document.createElement) |
| `backend/src/Components/Pages/CreatePage/PageTabs/GeneralForm.tsx` | [value, setValue] (useState) |
| `backend/src/Components/Products/Digital/AddDigitalProduct/DescriptionForm.tsx` | [value, setValue] (useState), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Products/Digital/AddDigitalProduct/GeneralForm.tsx` | { data: allCategoriesData } (useQuery), { data: allSubCategoriesData } (useQuery), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Products/Digital/AddDigitalProduct/MetaDataForm.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Products/Digital/AddDigitalProduct/index.tsx` | [errors, setErrors] (useState), searchParams (useSearchParams), { data: digitalProductByID, loading, error, refetch } (useQuery), { i18LangStatus } (useAppSelector), { t } (useTranslation), [formData, setFormData] (useState) |
| `backend/src/Components/Products/Digital/CategoryDigital/index.tsx` | [open, setOpen] (useState), [formValues, setFormValues] (useState), [page, setPage] (useState), [limit, setLimit] (useState), [errors, setErrors] (useState), [createCategory] (useMutation), { i18LangStatus } (useAppSelector), { t } (useTranslation), { data, loading, error, refetch } (useQuery) |
| `backend/src/Components/Products/Digital/ProductListDigital/index.tsx` | [statusFilter, setStatusFilter] (useState), [isDeleteId, setIsDeleteId] (useState), [modalOpen, setModalOpen] (useState), [rowsPerPage, setRowsPerPage] (useState), [page, setPage] (useState), { data: allProductData, refetch, loading } (useQuery), [deleteDigitalProduct] (useMutation), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Products/Digital/SubCategoryDigital/index.tsx` | [open, setOpen] (useState), [name, setName] (useState), [description, setDescription] (useState), [type, setType] (useState), [category, setCategory] (useState), [image, setImage] (useState), [page, setPage] (useState), [limit, setLimit] (useState), [errors, setErrors] (useState), [createSubCategory] (useMutation), { i18LangStatus } (useAppSelector), { t } (useTranslation), { data, loading, error, refetch } (useQuery), { data: allCategoriesData } (useQuery) |
| `backend/src/Components/Products/Physical/AddProduct/ProductCodeAndPrice.tsx` | FormData, ProductCodeAndPriceProps, { i18LangStatus } (useAppSelector), { t } (useTranslation), { data: allCategoriesData } (useQuery), { data: allSubCategoriesData } (useQuery) |
| `backend/src/Components/Products/Physical/AddProduct/ProductImages.tsx` | FormData, ProductImagesProps, [dummyImages, setDummyImages] (useState), [mainPreview, setMainPreview] (useState) |
| `backend/src/Components/Products/Physical/AddProduct/ProductSizeAndDescription.tsx` | FormData, ProductSizeAndDescriptionProps, [value, setValue] (useState), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Products/Physical/AddProduct/TotalProducts.tsx` | FormData, TotalProductsProps, { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Products/Physical/AddProduct/index.tsx` | searchParams (useSearchParams), { i18LangStatus } (useAppSelector), { t } (useTranslation), { data: physicalProductByID, loading, refetch, error } (useQuery), [formData, setFormData] (useState), [isHydrated, setIsHydrated] (useState), saveLock (useRef), [saving, setSaving] (useState), [errors, setErrors] (useState), [createPhysicalProduct] (useMutation), [updatePhysicalProduct] (useMutation) |
| `backend/src/Components/Products/Physical/Category/index.tsx` | [open, setOpen] (useState), [formValues, setFormValues] (useState), [page, setPage] (useState), [limit, setLimit] (useState), [errors, setErrors] (useState), [createCategory] (useMutation), { i18LangStatus } (useAppSelector), { t } (useTranslation), { data, loading, error, refetch } (useQuery) |
| `backend/src/Components/Products/Physical/ProductDetail/ProductDetailSlider.tsx` | [nav, setNav] (useState) |
| `backend/src/Components/Products/Physical/ProductDetail/ProductInformation/ProductQuantity.tsx` | ProductQuantityProps, [quantity, setQuantity] (useState) |
| `backend/src/Components/Products/Physical/ProductDetail/ProductInformation/index.tsx` | [open, setOpen] (useState), [rating, setRating] (useState), [active, setActive] (useState), [quantity, setQuantity] (useState), [color, setColor] (useState) |
| `backend/src/Components/Products/Physical/ProductDetail/index.tsx` | searchParams (useSearchParams), { data: physicalProductByID, loading, error } (useQuery) |
| `backend/src/Components/Products/Physical/ProductList/index.tsx` | [statusFilter, setStatusFilter] (useState), [isDeleteId, setIsDeleteId] (useState), [modalOpen, setModalOpen] (useState), [rowsPerPage, setRowsPerPage] (useState), [page, setPage] (useState), { data: allProductData, refetch, loading } (useQuery), [deletePhysicalProduct] (useMutation), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Products/Physical/SubCategory/index.tsx` | [open, setOpen] (useState), [name, setName] (useState), [description, setDescription] (useState), [type, setType] (useState), [category, setCategory] (useState), [image, setImage] (useState), [page, setPage] (useState), [limit, setLimit] (useState), [errors, setErrors] (useState), [createSubCategory] (useMutation), { i18LangStatus } (useAppSelector), { t } (useTranslation), { data, loading, error, refetch } (useQuery), { data: allCategoriesData } (useQuery) |
| `backend/src/Components/Sales/SaleOrders/index.tsx` | initialdata, [modal, setModal] (useState), [selectedOrder, setSelectedOrder] (useState), [formData, setFormData] (useState), [dates, setDates] (useState), [rowsPerPage, setRowsPerPage] (useState), [page, setPage] (useState), { data, loading, refetch } (useQuery), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Sales/SalesTransaction/index.tsx` | [rowsPerPage, setRowsPerPage] (useState), [page, setPage] (useState), { data, loading, refetch } (useQuery), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Settings/ProfileStatus.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Settings/TabProflle/DeactivateAccount.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Settings/TabProflle/DeleteAccount.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Settings/TabProflle/Notifications.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Settings/TabProflle/TabTable.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Settings/TabProflle/index.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Settings/index.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation), { data: getUser, loading, refetch } (useQuery) |
| `backend/src/Components/Users/CreateUser/UserTabs/AccountDetails.tsx` | FormData, Errors, AccountDetailsProps, { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Users/CreateUser/UserTabs/index.tsx` | Errors, FormData, Permission, { i18LangStatus } (useAppSelector), { t } (useTranslation), [activeTab, setActiveTab] (useState), [errors, setErrors] (useState), [formData, setFormData] (useState), searchParams (useSearchParams), { data: userByID, refetch } (useQuery), { data: allPermissions, loading, error } (useQuery), [createUser] (useMutation), [updateUser] (useMutation) |
| `backend/src/Components/Users/CreateUser/index.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Users/UsersList/index.tsx` | [modalOpen, setModalOpen] (useState), [isDeleteId, setIsDeleteId] (useState), [rowsPerPage, setRowsPerPage] (useState), [page, setPage] (useState), { data, loading, error, refetch } (useQuery), [deleteUser] (useMutation), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Components/Vendors/CreateVendor/index.tsx` | FormData, ErrorData, { i18LangStatus } (useAppSelector), { t } (useTranslation), [activeTab, setActiveTab] (useState), [formData, setFormData] (useState), [errors, setErrors] (useState), { data: allPermissions, loading, error } (useQuery), [createVendor] (useMutation), [updateVendor] (useMutation), searchParams (useSearchParams), { data: vendorByID, refetch } (useQuery) |
| `backend/src/Components/Vendors/VendorsList/index.tsx` | { i18LangStatus } (useAppSelector), { t } (useTranslation), [modalOpen, setModalOpen] (useState), [isDeleteId, setIsDeleteId] (useState), { data, loading, error, refetch } (useQuery), [deleteUser] (useMutation) |
| `backend/src/D.Ts/react-rating-stars-component.tsx` | RatingProps |
| `backend/src/GraphQL/Mutations/authMutations.js` | REGISTER_USER, LOGIN_USER, LOGOUT_USER |
| `backend/src/GraphQL/Mutations/categoryMutations.js` | CREATE_CATEGORY, DELETE_CATEGORY, UPDATE_CATEGORY, CREATE_SUB_CATEGORY, DELETE_SUB_CATEGORY, UPDATE_SUB_CATEGORY |
| `backend/src/GraphQL/Mutations/couponMutations.js` | CREATE_COUPON, DELETE_COUPON, UPDATE_COUPON |
| `backend/src/GraphQL/Mutations/invoiceMutations.js` | INVOICE_SEND_EMAIL |
| `backend/src/GraphQL/Mutations/mediaMutations.js` | DELETE_MEDIA, UPLOAD_MEDIA |
| `backend/src/GraphQL/Mutations/productMutation.js` | CREATE_PHYSICAL_PRODUCT, CREATE_DIGITAL_PRODUCT, DELETE_PHYSICAL_PRODUCT, DELETE_DIGITAL_PRODUCT, UPDATE_PHYSICAL_PRODUCT, UPDATE_DIGITAL_PRODUCT |
| `backend/src/GraphQL/Mutations/userMutations.js` | CREATE_USER, DELETE_USER, UPDATE_USER |
| `backend/src/GraphQL/Mutations/vendorMutations.js` | CREATE_VENDOR, DELETE_VENDOR, UPDATE_VENDOR |
| `backend/src/GraphQL/Queries/categoryQueries.js` | GET_CATEGORY, GET_ALL_CATEGORY, SUB_CATEGORY_ID, GET_SUB_CATEGORY, GET_ALL_SUBCATEGORY |
| `backend/src/GraphQL/Queries/couponQueries.js` | COUPON_LIST, GET_COUPON_BY_ID |
| `backend/src/GraphQL/Queries/dashboardQueries.js` | GET_DASHBOARD_CARDS |
| `backend/src/GraphQL/Queries/maisonMerchantQueries.ts` | GET_MERCHANT_PHYSICAL_PRODUCTS, MERCHANT_AI_STATUS, SUGGEST_PHYSICAL_PRODUCT |
| `backend/src/GraphQL/Queries/mediaQueries.js` | GET_MEDIA_LIST |
| `backend/src/GraphQL/Queries/notificationQueries.js` | GET_ALL_NOTIFICATION |
| `backend/src/GraphQL/Queries/productQueries.js` | GET_PHYSICAL_PRODUCT, GET_DIGITAL_PRODUCT, PHYSICAL_PRODUCT_BY_ID, DIGITAL_PRODUCT_BY_ID |
| `backend/src/GraphQL/Queries/transactionQueries.js` | GET_TRANSACTION, GET_ORDER_LIST |
| `backend/src/GraphQL/Queries/userQueries.js` | GET_ALL_PERMISSIONS, USER_LIST, USER_BY_ID, GET_USER |
| `backend/src/GraphQL/Queries/vendorQueries.js` | VENDOR_LIST, VENDOR_BY_ID |
| `backend/src/Layout/Customizer/index.tsx` | initialState, [side, setSide] (useState) |
| `backend/src/Layout/Footer/index.tsx` | { sidebar } (useAppSelector), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Layout/Header/Language.tsx` | LanguageProps, { i18LangStatus } (useAppSelector), { i18n } (useTranslation), pathname (usePathname), router (useRouter) |
| `backend/src/Layout/Header/Notification.tsx` | { data: notificationData } (useQuery) |
| `backend/src/Layout/Header/SearchHeader.tsx` | [searchbar, setSearchbar] (useState), { i18LangStatus } (useAppSelector), { t } (useTranslation) |
| `backend/src/Layout/Header/UserMenu.tsx` | router (useRouter), client (useApolloClient), { i18LangStatus } (useAppSelector), [logout, { loading }] (useMutation) |
| `backend/src/Layout/Header/index.tsx` | { sidebar, rightSidebar } (useAppSelector), { i18LangStatus } (useAppSelector), dispatch (useAppDispatch), { i18n } (useTranslation), pathname (usePathname), router (useRouter), [fullScreen, setFullScreen] (useState), [toggleSidebar, setToggleSidebar] (useState), [navMenus, setNavMenus] (useState), [currentLanguage, setCurrentLanguage] (useState), { data: notificationData } (useQuery), merchantAccount (useQuery) |
| `backend/src/Layout/Login/LoginTabs/LoginForm.tsx` | { i18LangStatus } (useAppSelector), [login, { loading }] (useMutation), [rememberMe, setRememberMe] (useState), [showPassword, setShowPassword] (useState), Errors, [errors, setErrors] (useState), [formValues, setFormValues] (useState), router (useRouter), client (useApolloClient) |
| `backend/src/Layout/Login/LoginTabs/RegisterForm.tsx` | [register] (useMutation), { i18LangStatus } (useAppSelector), router (useRouter), [formValues, setFormValues] (useState), [errors, setErrors] (useState), [loading, setLoading] (useState) |
| `backend/src/Layout/RightChatList/index.tsx` | { rightSidebar } (useAppSelector) |
| `backend/src/Layout/Sidebar/index.tsx` | MenuItem, { i18LangStatus } (useAppSelector), { sidebar } (useAppSelector), { t } (useTranslation), [mainmenu, setMainMenu] (useState), router (useRouter), client (useApolloClient), [logoutMutation] (useMutation) |
| `backend/src/Redux/LanguageReducer.tsx` | LangState, initialState, LangReducer (createSlice) |
| `backend/src/Redux/LayoutReducer.tsx` | LayoutSlice (createSlice) |
| `backend/src/Redux/Store.tsx` | store (configureStore), RootState, AppDispatch |
| `backend/src/Types/Layout.tsx` | CommonBreadcrumbType |
| `backend/src/app/ApolloWrapper.tsx` | [client] (useState) |
| `backend/src/app/[lng]/(MainBody)/layout.tsx` | pathname (usePathname) |
| `backend/src/app/i18n/client.ts` | ret (useTranslationOrg), [activeLng, setActiveLng] (useState) |
| `frontend/GraphQL/Mutations/authMutations.js` | REGISTER_USER, LOGIN_USER, LOGOUT_USER, FORGET_PASSWORD, RESET_PASSWORD |
| `frontend/GraphQL/Mutations/cartMutations.js` | CREATE_ADD_TO_CART, DELETE_CART_ITEM, UPDATE_CART_ITEM |
| `frontend/GraphQL/Mutations/comingsoonMutations.js` | NOTIFY_ME |
| `frontend/GraphQL/Mutations/favouriteMutations.js` | REMOVE_FAVOURITE, ADD_TO_FAVOURITE |
| `frontend/GraphQL/Mutations/orderMutations.js` | CREATE_ORDER, CANCEL_CHECKOUT |
| `frontend/GraphQL/Mutations/reviewMutations.js` | WRITE_REVIEW, UPDATE_REVIEW |
| `frontend/GraphQL/Queries/cartQueries.js` | GET_CART |
| `frontend/GraphQL/Queries/categoriesQueries.js` | GET_CATEGORY_LIST |
| `frontend/GraphQL/Queries/favouriteQueries.js` | GET_FAVOURITE_PRODUCT |
| `frontend/GraphQL/Queries/orderQueries.js` | GET_MY_ORDERS |
| `frontend/GraphQL/Queries/productQueries.js` | GET_PHYSICAL_PRODUCT, GET_DIGITAL_PRODUCT, PHYSICAL_PRODUCT_BY_ID, DIGITAL_PRODUCT_BY_ID |
| `frontend/GraphQL/Queries/reviewQueries.js` | GET_REVIEWS |
| `frontend/GraphQL/Queries/transactionQueries.js` | GET_ALL_TRANSACTIONS |
| `frontend/components/LocalLink.jsx` | router (useRouter) |
| `frontend/components/common/Collections/LiveCatalog.js` | PHYSICAL_CATALOG, DIGITAL_CATALOG, [selectedKind, setSelectedKind] (useState), [page, setPage] (useState), [sort, setSort] (useState), [inStock, setInStock] (useState), { text, locale } (useStoreText), router (useRouter), { data, loading, error, refetch } (useQuery), { add, busyId, error: addError } (useAddToCart) |
| `frontend/components/common/Modal.js` | [modal, setModal] (useState) |
| `frontend/components/common/Paragraph.js` | { t } (useTranslation) |
| `frontend/components/common/product-box/ProductBox1.js` | router (useRouter), cartContext (useContext), curContext (useContext), [image, setImage] (useState), [modal, setModal] (useState), [modalCompare, setModalCompare] (useState) |
| `frontend/components/common/widgets/Tap-Top.js` | [goingUp, setGoingUp] (useState) |
| `frontend/components/common/widgets/countdownComponent.js` | { t } (useTranslation) |
| `frontend/components/containers/Cart.js` | context (useContext), currContext (useContext), [openSide, setOpenSide] (useState) |
| `frontend/components/containers/CartContainer.js` | { t } (useTranslation), [customer, setCustomer] (useState), { data, loading, refetch } (useQuery) |
| `frontend/components/customizer/theme-settings.js` | [isOpen, setIsOpen] (useState), [collapse, setCollapse] (useState), context (useContext), [themeLayout, setThemeLayout] (useState), [modal, setModal] (useState) |
| `frontend/components/headers/Language.tsx` | { t } (useTranslation), { language, changeLanguage } (useLanguage) |
| `frontend/components/headers/common/Icon-topbar1.js` | context (useContext) |
| `frontend/components/headers/common/cart-header.js` | [deleteCart, { loading }] (useMutation) |
| `frontend/components/headers/common/currency.js` | router (useRouter) |
| `frontend/components/headers/common/navbar.js` | { t } (useTranslation), [navClose, setNavClose] (useState), router (useRouter), [mainmenu, setMainMenu] (useState) |
| `frontend/components/headers/common/sidebar.js` | { data: categoriesData, loading, refetch, } (useQuery) |
| `frontend/components/headers/common/sidemenu.js` | [navClose, setNavClose] (useState), [mainmenu, setMainMenu] (useState) |
| `frontend/components/headers/common/topbar-dark.js` | { t } (useTranslation), [localstorage, setLocalStorage] (useState), [logoutUser] (useMutation) |
| `frontend/components/storefront/CatalogPage.js` | { text } (useStoreText) |
| `frontend/components/storefront/OrderSummary.js` | { text, locale } (useStoreText) |
| `frontend/components/storefront/ProductCard.js` | { text, locale } (useStoreText) |
| `frontend/components/storefront/ProductPage.js` | [index, setIndex] (useState), { text } (useStoreText), router (useRouter), { text } (useStoreText), physical (useQuery), digital (useQuery) |
| `frontend/components/storefront/ProductPurchase.js` | { text, locale } (useStoreText), [color, setColor] (useState), [size, setSize] (useState), [quantity, setQuantity] (useState), { add, busyId, error } (useAddToCart) |
| `frontend/components/storefront/StoreFooter.js` | { text } (useStoreText) |
| `frontend/components/storefront/StoreHeader.js` | { text, locale } (useStoreText), router (useRouter), client (useApolloClient), { customer } (useCustomer), [search, setSearch] (useState), [logout, { loading: loggingOut }] (useMutation), { data, refetch } (useQuery) |
| `frontend/components/storefront/useAddToCart.js` | [createCart] (useMutation), [busyId, setBusyId] (useState), [error, setError] (useState), pending (useRef), router (useRouter), { customer, ready } (useCustomer), { text, locale } (useStoreText) |
| `frontend/components/storefront/useCustomer.js` | CustomerSession (createContext), CURRENT_CUSTOMER, client (useApolloClient), [session, setSession] (useState) |
| `frontend/components/storefront/useFormReady.js` | [hydrated, setHydrated] (useState) |
| `frontend/components/storefront/useStoreText.js` | router (useRouter) |
| `frontend/context/LanguageContext.tsx` | LanguageContext (createContext), router (useRouter), { i18n } (useTranslation), context (useContext) |
| `frontend/helpers/Compare/CompareContext.js` | Context (createContext), [compareItems, setcompareItems] (useState) |
| `frontend/helpers/Currency/CurrencyContext.js` | Context (createContext), [selectedCurr, selectedCurrency] (useState) |
| `frontend/helpers/apollo.js` | store (useMemo) |
| `frontend/helpers/cart/CartContext.js` | [cartItems, setCartItems] (useState), [cartTotal, setCartTotal] (useState), [quantity, setQuantity] (useState), [stock, setStock] (useState) |
| `frontend/helpers/cart/index.js` | CartContext (createContext) |
| `frontend/helpers/filter/FilterContext.js` | FilterContext (createContext) |
| `frontend/helpers/filter/FilterProvider.js` | router (useRouter), [selectedCategory, setSelectedCategory] (useState), [selectedBrands, setSelectedBrands] (useState), [selectedColor, setSelectedColor] (useState), [selectedSize, setSelectedSize] (useState), [selectedPrice, setSelectedPrice] (useState), [isChecked, setIsChecked] (useState), [filterChecked, setFilterChecked] (useState) |
| `frontend/helpers/theme-setting/SettingContext.js` | SettingContext (createContext) |
| `frontend/helpers/theme-setting/SettingProvider.js` | [layoutState, setLayoutState] (useState), [layoutColor, setLayoutColor] (useState) |
| `frontend/helpers/wishlist/WishlistContext.js` | Context (createContext), [wishlistItems, setWishlistItems] (useState) |
| `frontend/pages/[lng]/index.js` | { text } (useStoreText) |
| `frontend/pages/[lng]/layouts/Fashion/Components/Banner.js` | { t } (useTranslation) |
| `frontend/pages/[lng]/layouts/Fashion/Components/Collection-Banner.js` | { t } (useTranslation), { t } (useTranslation) |
| `frontend/pages/[lng]/layouts/Fashion/Components/MasterBanner.js` | { t } (useTranslation) |
| `frontend/pages/[lng]/layouts/Fashion/Components/MasterParallaxBanner.js` | {t} (useTranslation) |
| `frontend/pages/[lng]/page/account/common/cardElement.js` | { text } (useStoreText) |
| `frontend/pages/[lng]/page/account/common/cart-page.js` | { customer, ready } (useCustomer), { text, locale } (useStoreText), router (useRouter), [address, setAddress] (useState), [addressReady, setAddressReady] (useState), [busy, setBusy] (useState), [notice, setNotice] (useState), [actionError, setActionError] (useState), [recoveryOrderId, setRecoveryOrderId] (useState), pending (useRef), [updateCart] (useMutation), [deleteCart] (useMutation), [createOrder] (useMutation), [cancelCheckout] (useMutation), { data, loading, error, refetch } (useQuery), recovery (useQuery) |
| `frontend/pages/[lng]/page/account/common/ordersPage.js` | { text, locale } (useStoreText), { customer, ready } (useCustomer), { data, loading, error, refetch } (useQuery) |
| `frontend/pages/[lng]/page/account/common/wishlist-page.js` | { t } (useTranslation), [createcart] (useMutation), [removeFavourite] (useMutation), [userData, setUserData] (useState), { data: favouriteData, loading, refetch, } (useQuery) |
| `frontend/pages/[lng]/page/account/dashboard.js` | [accountInfo,setAccountInfo] (useState), [narrow, setNarrow] (useState) |
| `frontend/pages/[lng]/page/account/forget-pwd.js` | [email, setEmail] (useState), [forgetPasswordMutation] (useMutation), { t } (useTranslation) |
| `frontend/pages/[lng]/page/account/login.js` | { text, locale } (useStoreText), router (useRouter), ready (useFormReady), client (useApolloClient), [email, setEmail] (useState), [password, setPassword] (useState), [error, setError] (useState), [login, { loading }] (useMutation), pending (useRef) |
| `frontend/pages/[lng]/page/account/orders.js` | { t } (useTranslation) |
| `frontend/pages/[lng]/page/account/password-reset/[id].js` | [password, setPassword] (useState), [confirmPassword, setConfirmPassword] (useState), [resetPassword, { loading }] (useMutation), router (useRouter), ready (useFormReady), { t } (useTranslation) |
| `frontend/pages/[lng]/page/account/register.js` | { text, locale } (useStoreText), router (useRouter), ready (useFormReady), [form, setForm] (useState), [error, setError] (useState), [createCustomer, { loading }] (useMutation), pending (useRef) |
| `frontend/pages/[lng]/page/account/wishlist.js` | { t } (useTranslation) |
| `frontend/pages/[lng]/page/coming-soon.js` | { t } (useTranslation), [notifyMe, { loading }] (useMutation) |
| `frontend/pages/[lng]/page/compare.js` | contextCompare (useContext), { t } (useTranslation), [createcart] (useMutation) |
| `frontend/pages/[lng]/page/faq.js` | [isOpen, setIsOpen] (useState) |
| `frontend/pages/[lng]/page/order-success.js` | { text, locale } (useStoreText), router (useRouter), { customer, ready } (useCustomer), [timedOut, setTimedOut] (useState), { data, loading, error, refetch, startPolling, stopPolling } (useQuery) |
| `frontend/pages/[lng]/page/vendor/common/profile.js` | [sidebarView, setSidebarView] (useState) |
| `frontend/pages/[lng]/product-details/[id].js` | { text } (useStoreText) |
| `frontend/pages/[lng]/product-details/common/accordian_exple.js` | [isOpen, setIsOpen] (useState), [isDetail, setIsDetail] (useState), [isReview, setIsReview] (useState) |
| `frontend/pages/[lng]/product-details/common/detail-box.js` | CurContect (useContext), cartContext (useContext) |
| `frontend/pages/[lng]/product-details/common/filter.js` | { t } (useTranslation), [isBrandOpen, setIsBrandOpen] (useState), { data: categoriesData, loading, refetch, } (useQuery) |
| `frontend/pages/[lng]/product-details/common/product-tab.js` | [activeTab, setActiveTab] (useState), [rating, setRating] (useState), [comment, setComment] (useState), [currentPage, setCurrentPage] (useState), [editingReviewId, setEditingReviewId] (useState), { t } (useTranslation), [add_review] (useMutation), [update_review] (useMutation), router (useRouter), [userData, setUserData] (useState), { data: reviewsData, loading, refetch, } (useQuery) |
| `frontend/pages/[lng]/product-details/common/product_section.js` | { t } (useTranslation), router (useRouter), compareContext (useContext), [quantity, setQuantity] (useState), [selectedProduct, setSelectedProduct] (useState), [modal, setModal] (useState), [createcart] (useMutation), [addtofavourite] (useMutation), { data: allPhysicalProductData, loading: loadingPhysical, error: errorPhysical, } (useQuery), { data: allDigitalProductData, loading: loadingDigital, error: errorDigital, } (useQuery) |
| `frontend/pages/[lng]/product-details/common/service.js` | { t } (useTranslation) |
| `frontend/pages/[lng]/product-details/common/swatch-detail-price.js` | [modal, setModal] (useState), CurContect (useContext), cartContext (useContext) |
| `frontend/pages/[lng]/product-details/common/vertical-product-tab.js` | [activeTab, setActiveTab] (useState) |
| `frontend/pages/[lng]/product-details/product/leftSidebarPage.js` | router (useRouter), { loading, data: physicalProductData } (useQuery), { data: digitalProductData } (useQuery), [nav1, setNav1] (useState), [nav2, setNav2] (useState), [slider1, setSlider1] (useState), [slider2, setSlider2] (useState), [currentImage, setCurrentImage] (useState) |
| `frontend/pages/[lng]/productList/[id].js` | [searchTerm, setSearchTerm] (useState), [currentPage, setCurrentPage] (useState), [sortOrder, setSortOrder] (useState), { t } (useTranslation), router (useRouter), { data: allPhysicalProductData, loading: loadingPhysical, error: errorPhysical, } (useQuery), { data: allDigitalProductData, loading: loadingDigital, error: errorDigital, } (useQuery) |
| `frontend/pages/[lng]/shop/common/category.js` | context (useContext), [isCategoryOpen, setIsCategoryOpen] (useState), { data: categoriesData, loading, error } (useQuery) |
| `frontend/pages/[lng]/shop/common/color.js` | context (useContext), [isOpen, setIsOpen] (useState), { data: allPhysicalProductData, loading, error, } (useQuery) |
| `frontend/pages/[lng]/shop/common/newProduct.js` | { t } (useTranslation), { data: allPhysicalProductData, loading: loadingPhysical, error: errorPhysical, } (useQuery), { data: allDigitalProductData, loading: loadingDigital, error: errorDigital, } (useQuery) |
| `frontend/pages/[lng]/shop/common/price.js` | [isOpen, setIsOpen] (useState), context (useContext), [values, setValues] (useState), router (useRouter), [url, setUrl] (useState) |
| `frontend/pages/_document.js` | MyDocument |
