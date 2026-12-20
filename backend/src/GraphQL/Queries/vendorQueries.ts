import { gql } from "@apollo/client";

export const VENDOR_LIST = gql`
  query Vendors($page: Int!, $limit: Int!) {
    vendors(page: $page, limit: $limit) {
      vendors {
        id
        name
        email
        businessType
        contactNumber
        address
        company
        logo
        status
        permissions
      }
      totalCount
      totalPages
      currentPage
      perPage
    }
  }
`;

export const VENDOR_BY_ID = gql`
  query VendorById($vendorId: ID!) {
    vendorById(vendorId: $vendorId) {
      id
      name
      email
      businessType
      contactNumber
      address
      company
      logo
      status
      permissions
    }
  }
`;
