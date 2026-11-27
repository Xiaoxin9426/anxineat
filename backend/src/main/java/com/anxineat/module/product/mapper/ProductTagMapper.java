package com.anxineat.module.product.mapper;

import com.anxineat.module.product.entity.ProductTag;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/**
 * 商品标签 + 商品-标签关联。
 */
@Mapper
public interface ProductTagMapper extends BaseMapper<ProductTag> {

    @Select("SELECT * FROM product_tag WHERE status = 1 ORDER BY sort ASC, id ASC")
    List<ProductTag> selectAllActive();

    /** 某商品挂载的标签（按 sort），仅启用标签 */
    @Select("""
            SELECT t.* FROM product_tag t
              JOIN product_tag_rel r ON r.tag_id = t.id
             WHERE r.product_id = #{productId} AND t.status = 1
             ORDER BY r.sort ASC, t.id ASC
            """)
    List<ProductTag> selectByProduct(@Param("productId") Long productId);

    /** 批量取多商品的标签（菜单列表用） */
    @Select("""
            <script>
            SELECT t.id AS tagId, t.name, t.color, r.product_id AS productId, r.sort
              FROM product_tag t
              JOIN product_tag_rel r ON r.tag_id = t.id
             WHERE t.status = 1 AND r.product_id IN
             <foreach collection='productIds' item='id' open='(' separator=',' close=')'>#{id}</foreach>
             ORDER BY r.sort ASC
            </script>
            """)
    List<ProductTagRelRow> selectRelByProducts(@Param("productIds") List<Long> productIds);

    @Insert("INSERT INTO product_tag_rel (product_id, tag_id, sort) VALUES (#{productId}, #{tagId}, #{sort}) "
            + "ON DUPLICATE KEY UPDATE sort = VALUES(sort)")
    int upsertRel(@Param("productId") Long productId, @Param("tagId") Long tagId, @Param("sort") int sort);

    @Delete("DELETE FROM product_tag_rel WHERE product_id = #{productId}")
    int deleteByProduct(@Param("productId") Long productId);

    /** 关联行（非独立表实体，select 用） */
    class ProductTagRelRow {
        public Long productId;
        public Long tagId;
        public String name;
        public String color;
        public Integer sort;
    }
}
