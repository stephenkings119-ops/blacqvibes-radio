import { listContactMessages, updateContactMessageStatus } from "../contact/contactApi";

export function getContactMessages(filters) {
  return listContactMessages(filters);
}

export async function setContactMessageStatus(id, status) {
  const result = await updateContactMessageStatus(id, status);
  return result.item;
}
