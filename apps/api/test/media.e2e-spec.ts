import {detectImage} from '../src/media/media.service';
describe('image signatures',()=>{
  it('rejects HTML/SVG and invalid input',()=>{expect(detectImage(Buffer.from('<svg></svg>'))).toBeNull();expect(detectImage(Buffer.alloc(0))).toBeNull();});
  it('recognizes the supported container signatures',()=>{
    expect(detectImage(Buffer.from([137,80,78,71,13,10,26,10]))).toBe('image/png');
    expect(detectImage(Buffer.from([255,216,255]))).toBe('image/jpeg');
    expect(detectImage(Buffer.from('RIFF0000WEBP'))).toBe('image/webp');
  });
});
