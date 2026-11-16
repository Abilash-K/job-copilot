const assetPathPrefix = "./assets";
const imgCheck = `${assetPathPrefix}/b9041.svg`;
const imgCheck1 = `${assetPathPrefix}/4d7dd.svg`;
const imgCheck2 = `${assetPathPrefix}/22c80.svg`;

type CheckboxProps = {
  className?: string;
  selected?: boolean;
  size?: "Large" | "Medium" | "Small";
};

export default function Checkbox({ className, selected = false, size = "Small" }: CheckboxProps) {
  const isLargeAndSelected = size === "Large" && selected;
  const isMediumAndNotSelected = size === "Medium" && !selected;
  const isMediumAndSelected = size === "Medium" && selected;
  const isSmallAndNotSelected = size === "Small" && !selected;
  const isSmallAndSelected = size === "Small" && selected;
  return (
    <button className={className || `block border-[1.5px] border-solid relative ${isSmallAndSelected ? "bg-[#006ffd] border-[#006ffd] rounded-[4px] size-[16px]" : isSmallAndNotSelected ? "border-[#c5c6cc] rounded-[4px] size-[16px]" : isMediumAndSelected ? "bg-[#006ffd] border-[#006ffd] rounded-[6px] size-[24px]" : isMediumAndNotSelected ? "border-[#c5c6cc] rounded-[6px] size-[24px]" : isLargeAndSelected ? "bg-[#006ffd] border-[#006ffd] rounded-[8px] size-[32px]" : "border-[#c5c6cc] rounded-[8px] size-[32px]"}`} id={isSmallAndSelected ? "node-8_398" : isSmallAndNotSelected ? "node-8_394" : isMediumAndSelected ? "node-8_389" : isMediumAndNotSelected ? "node-8_385" : isLargeAndSelected ? "node-8_380" : "node-8_376"}>
      {selected && (
        <div className={`-translate-x-1/2 -translate-y-1/2 absolute left-1/2 top-1/2 ${isSmallAndSelected ? "size-[10px]" : isMediumAndSelected ? "size-[12px]" : "size-[16px]"}`} id={isSmallAndSelected ? "node-8_509" : isMediumAndSelected ? "node-8_502" : "node-8_500"} data-name="Check">
          <img alt="" className="absolute block inset-0 max-w-none size-full" src={isSmallAndSelected ? imgCheck2 : isMediumAndSelected ? imgCheck1 : imgCheck} />
        </div>
      )}
    </button>
  );
}
