import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

const layoutSlice = createSlice({
  name: "layoutSlice",
  initialState: { sidebar: false },
  reducers: {
    setOpenCloseSidebar(state, action: PayloadAction<boolean>) {
      state.sidebar = action.payload;
    },
  },
});

export const { setOpenCloseSidebar } = layoutSlice.actions;
export default layoutSlice.reducer;
